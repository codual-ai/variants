import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DESIGN_FOLDER } from "@codual/variants-core";
import { git, gitWithIndex } from "@codual/variants-runner";
import { DESIGN_REF_UPDATE, freeDesignBranch, hasBranch, MAX_SAME_NAME } from "./design-branch.js";
import { changedFiles, headCommit, LITERAL } from "./repo.js";

type Refused = { ok: false; reason: string };

/** The new branch and its one commit, or why there is none. */
export type ApplyResult = { ok: true; branch: string; commit: string } | Refused;

export interface ApplyRequest {
  repo: string;
  /** The commits the variant grew through, oldest first: the tree's own, then each variant it came from. */
  chain: readonly [string, ...string[]];
  /** The variant's commit. */
  commit: string;
  /** The variant's name, which names the branch and its commit. */
  name: string;
}

const MAX_NAMED_FILES = 3;
const ABSENT = "absent";
const IN_PROGRESS = [
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "rebase-merge",
  "rebase-apply",
] as const;
// Where a rebase in progress keeps the name of the branch it is moving.
const REBASED_BRANCH = ["rebase-merge/head-name", "rebase-apply/head-name"] as const;
const IDENTITY = ["user.name", "user.email"] as const;
// `git ls-tree` lines: mode, type and object id, a tab, then the path.
const TREE_ENTRY = /^(\S+) (\S+) (\S+)\t(.*)$/s;
const FOLDER = "tree";
// To `git update-index --index-info`, mode 0 takes the path out, beside an object id of the repository's length.
const removalFor = (objectId: string) => `0 ${"0".repeat(objectId.length)}`;

const listed = (files: readonly string[]) =>
  files.slice(0, MAX_NAMED_FILES).join(", ") + (files.length > MAX_NAMED_FILES ? "…" : "");

const refused = (reason: string): Refused => ({ ok: false, reason });

/**
 * Puts the variant's version of the files it changed in one commit on a new branch, `design/<name>`, from the commit
 * that is checked out. The checkout stays as it is: its branch, index and files, uncommitted and untracked ones
 * too, are never read or written. Each file in the checked-out commit must still be as one of the commits the
 * variant grew through left it (so merging a saved variant and refining it again works). Refuses during a merge,
 * rebase or cherry-pick, and when git has no name and email to make the commit with. Only `undoVariant` deletes the branch.
 */
export async function applyVariant({ repo, chain, commit, name }: ApplyRequest): Promise<ApplyResult> {
  if (await isBusy(repo)) {
    return refused("Finish the merge, rebase or cherry-pick in progress, then save this variant.");
  }
  const changed = await Promise.all(chain.map((from) => changedFiles(repo, from, commit)));
  const files = [...new Set(changed.flat())];
  const head = await headCommit(repo);
  const mine = await objectsAt(repo, head, files);
  const theirs = await objectsAt(repo, commit, files);
  const known = [...(await Promise.all(chain.map((each) => objectsAt(repo, each, files)))), theirs];
  const moved = files.filter((rel) => !known.some((objects) => objects.get(rel) === mine.get(rel)));
  if (moved.length > 0) {
    return refused(
      `${listed(moved)} changed in your branch since these variants were made, so Codual won't overwrite it.`,
    );
  }
  const differing = files.filter((rel) => theirs.get(rel) !== mine.get(rel));
  if (differing.length === 0) return refused("This variant has no changes to save.");
  const added = differing.filter((rel) => theirs.get(rel) !== ABSENT);
  const obstructed = await obstructedFiles(repo, head, added);
  if (obstructed.length > 0) {
    return refused(
      `Your branch now has other files where ${listed(obstructed)} would go, so Codual won't replace them.`,
    );
  }
  if (!(await hasIdentity(repo))) {
    return refused(
      "Git doesn't know your name and email yet. Set user.name and user.email with git config, then save again.",
    );
  }
  if (await hasBranch(repo, DESIGN_FOLDER)) {
    return refused(
      `Your branch named ${DESIGN_FOLDER} leaves no room for ${DESIGN_FOLDER}/… branches. Rename it, then save again.`,
    );
  }
  const branch = await freeDesignBranch(repo, name);
  if (branch === undefined) {
    return refused(
      `You have ${MAX_SAME_NAME} branches named after ${name}. Delete or rename one, then save again.`,
    );
  }
  const design = await commitOn(
    repo,
    head,
    indexEntries(differing, theirs, removalFor(head)),
    `Design: ${name}`,
  );
  // The empty old value makes git refuse when the branch appeared meanwhile.
  await git(repo, [...DESIGN_REF_UPDATE, `refs/heads/${branch}`, design, ""]);
  return { ok: true, branch, commit: design };
}

/** Why Undo left a branch, with what the person can do about it. */
const kept = (branch: string, why: string) =>
  refused(`${branch} ${why}, so it was kept. Delete it yourself if you don't want it.`);

/**
 * Deletes the branch a variant was just saved as, while it is still a plain branch ending at the `commit` saving
 * made, and no worktree has it checked out or is rebasing it. One already gone counts as undone.
 */
export async function undoVariant(saved: {
  repo: string;
  branch: string;
  commit: string;
}): Promise<{ ok: true } | Refused> {
  const { repo, branch, commit } = saved;
  const [now = "", checkedOutIn = "", pointsTo = ""] = (
    await git(repo, [
      "for-each-ref",
      "--format=%(objectname)%00%(worktreepath)%00%(symref)",
      `refs/heads/${branch}`,
    ])
  )
    .trimEnd()
    .split("\0");
  if (now === "") return { ok: true };
  if (now !== commit || pointsTo !== "") return kept(branch, "has changed since");
  if (checkedOutIn !== "") return kept(branch, "is checked out");
  if (await isBeingRebased(repo, branch)) return kept(branch, "is being rebased");
  // `git branch` deletes the branch itself, never one it points to, and refuses one git knows to be in use.
  return git(repo, ["branch", "--delete", "--force", "--", branch]).then(
    () => ({ ok: true }) as const,
    () => kept(branch, "couldn't be deleted"),
  );
}

/** Whether a rebase stopped part-way, in any worktree, is moving `branch`: it isn't checked out meanwhile. */
async function isBeingRebased(repo: string, branch: string): Promise<boolean> {
  const common = path.resolve(repo, (await git(repo, ["rev-parse", "--git-common-dir"])).trim());
  // No folder while the repository has one worktree.
  const linked = await readdir(path.join(common, "worktrees")).catch(() => []);
  const gitFolders = [common, ...linked.map((name) => path.join(common, "worktrees", name))];
  const rebased = await Promise.all(
    gitFolders.flatMap((folder) =>
      REBASED_BRANCH.map((file) => readFile(path.join(folder, file), "utf8").catch(() => "")),
    ),
  );
  return rebased.some((ref) => ref.trim() === `refs/heads/${branch}`);
}

/** `files` as lines for `git update-index -z --index-info`: each one's mode and object in `objects`, or `removal`. */
function indexEntries(
  files: readonly string[],
  objects: ReadonlyMap<string, string>,
  removal: string,
): string {
  return files
    .map((rel) => {
      const object = objects.get(rel) ?? ABSENT;
      return `${object === ABSENT ? removal : object}\t${rel}\0`;
    })
    .join("");
}

/**
 * A commit on `parent` whose tree is the parent's with `entries` (lines for `git update-index -z --index-info`) put
 * in. Built in an index of its own, in a temporary folder removed afterwards.
 */
export async function commitOn(
  repo: string,
  parent: string,
  entries: string,
  message: string,
): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "variants-apply-"));
  try {
    const index = path.join(folder, "index");
    await gitWithIndex(index, repo, ["read-tree", parent]);
    await gitWithIndex(index, repo, ["update-index", "-z", "--index-info"], entries);
    const tree = (await gitWithIndex(index, repo, ["write-tree"])).trim();
    return (await git(repo, ["commit-tree", tree, "-p", parent, "-m", message])).trim();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const foldersOf = (rel: string) =>
  rel
    .split("/")
    .slice(0, -1)
    .map((_, depth, parts) => parts.slice(0, depth + 1).join("/"));

/**
 * The files that can't go into `commit` without taking others out: it has a folder where the file goes, or a file
 * where one of the file's folders goes.
 */
async function obstructedFiles(repo: string, commit: string, files: readonly string[]): Promise<string[]> {
  // With no paths, git would list every file.
  if (files.length === 0) return [];
  const paths = [...new Set(files.flatMap((rel) => [rel, ...foldersOf(rel)]))];
  const out = await git(repo, [LITERAL, "ls-tree", "-t", "-z", commit, "--", ...paths]);
  const isFolder = new Map<string, boolean>();
  for (const entry of out.split("\0")) {
    const [, , type, , rel] = TREE_ENTRY.exec(entry) ?? [];
    if (rel !== undefined) isFolder.set(rel, type === FOLDER);
  }
  return files.filter(
    (rel) => isFolder.get(rel) === true || foldersOf(rel).some((folder) => isFolder.get(folder) === false),
  );
}

/** Whether git's settings name the person; without them git would sign the commit with the computer's name. */
async function hasIdentity(repo: string): Promise<boolean> {
  const values = await Promise.all(
    IDENTITY.map((key) => git(repo, ["config", "--get", key]).catch(() => "")),
  );
  return values.every((value) => value.trim() !== "");
}

async function isBusy(repo: string): Promise<boolean> {
  for (const name of IN_PROGRESS) {
    const location = (await git(repo, ["rev-parse", "--git-path", name])).trim();
    if (existsSync(path.resolve(repo, location))) return true;
  }
  return false;
}

/** Each file's mode and object id at `commit`, or `ABSENT` where the commit doesn't have it. */
async function objectsAt(
  repo: string,
  commit: string,
  files: readonly string[],
): Promise<Map<string, string>> {
  const objects = new Map(files.map((rel) => [rel, ABSENT]));
  // With no paths, git would list every file.
  if (files.length === 0) return objects;
  const out = await git(repo, [LITERAL, "ls-tree", "-r", "-z", commit, "--", ...files]);
  for (const entry of out.split("\0")) {
    const [, mode, , object, rel] = TREE_ENTRY.exec(entry) ?? [];
    if (mode !== undefined && object !== undefined && rel !== undefined)
      objects.set(rel, `${mode} ${object}`);
  }
  return objects;
}
