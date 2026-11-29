import { existsSync } from "node:fs";
import { lstat, rm } from "node:fs/promises";
import path from "node:path";
import { git } from "@codual/variants-runner";
import { changedFiles, LITERAL } from "./repo.js";

type Refused = { ok: false; reason: string };

/** The files written, and the earlier variant's files put back as they are in the branch first. */
export type ApplyResult = { ok: true; files: readonly string[]; replaced: readonly string[] } | Refused;

export interface ApplyRequest {
  repo: string;
  /** The commits the variant grew through, oldest first: the tree's own, then each variant it came from. */
  chain: readonly [string, ...string[]];
  /** The variant's commit. */
  commit: string;
  /** The commit of a variant used before and not committed, whose files this one replaces. */
  earlier?: string;
}

// Each `git status --porcelain=v1` entry is two status letters and a space before the path.
const STATUS_PREFIX_LENGTH = 3;
const MAX_NAMED_FILES = 3;
const ABSENT = "absent";
const IN_PROGRESS = [
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "rebase-merge",
  "rebase-apply",
] as const;
// `git ls-tree` lines: mode, type and object id, a tab, then the path.
const TREE_ENTRY = /^(\S+) \S+ (\S+)\t(.*)$/s;

const listed = (files: readonly string[]) =>
  files.slice(0, MAX_NAMED_FILES).join(", ") + (files.length > MAX_NAMED_FILES ? "…" : "");

/**
 * Writes the variant's version of the files it changed into the user's working tree, uncommitted, for them to
 * review and commit. Each file in the branch must still be as one of the commits the variant grew through left it
 * (so committing a used variant and refining it again works), and none may have uncommitted changes. An `earlier`
 * variant's files still as it wrote them are put back as they are in the branch first, so this one replaces it; one
 * edited by hand since refuses the use. Refuses during a merge, rebase or cherry-pick, and when a file or symlink
 * stands where a folder goes. No other file is touched.
 */
export async function applyVariant({ repo, chain, commit, earlier }: ApplyRequest): Promise<ApplyResult> {
  if (await isBusy(repo)) {
    return {
      ok: false,
      reason: "Finish the merge, rebase or cherry-pick in progress, then use this variant.",
    };
  }
  const changed = await Promise.all(chain.map((from) => changedFiles(repo, from, commit)));
  const files = [...new Set(changed.flat())];
  if (files.length === 0) return { ok: false, reason: "This variant has no changes to use." };
  const obstructed = await obstructedFiles(repo, files);
  if (obstructed.length > 0) {
    return { ok: false, reason: `A file is already where ${listed(obstructed)} would go.` };
  }
  const moved = await movedFiles(repo, [...chain, commit], files);
  if (moved.length > 0) {
    return {
      ok: false,
      reason: `${listed(moved)} changed in your branch since these variants were made, so Codual won't overwrite it.`,
    };
  }
  const earlierFiles = earlier === undefined ? [] : await changedFiles(repo, chain[0], earlier);
  const replaced = earlier === undefined ? [] : await unchangedSince(repo, earlier, earlierFiles);
  const dirty = await dirtyFiles(
    repo,
    [...new Set([...files, ...earlierFiles])].filter((rel) => !replaced.includes(rel)),
  );
  if (dirty.length > 0) {
    return {
      ok: false,
      reason: `You have uncommitted changes to ${listed(dirty)}. Commit or stash them, then use this variant again.`,
    };
  }
  await putBack(repo, replaced);
  return { ok: true, files: await writeFrom(repo, commit, files), replaced };
}

export const CHANGED_SINCE = "Those files changed since. Undo them in your editor.";

/** A variant's files as they were before it was used: its commit, and the files it wrote. */
interface UsedFiles {
  commit: string;
  files: readonly string[];
}

/**
 * Puts the files a used variant wrote back as they were before it: as they are in the branch, removing any it added,
 * then the files of the variant it `replaced` as that one wrote them. Refuses, touching nothing, when any file it
 * would write changed since: one of its own no longer holding what it wrote, or one only the replaced variant wrote
 * no longer as it is in the branch.
 */
export async function undoVariant({
  repo,
  commit,
  files,
  replaced,
}: UsedFiles & { repo: string; replaced?: UsedFiles }): Promise<{ ok: true } | Refused> {
  const replacedOnly = replaced?.files.filter((rel) => !files.includes(rel)) ?? [];
  const isOwnUnchanged = (await unchangedSince(repo, commit, files)).length === files.length;
  const isReplacedUnchanged =
    (await unchangedSince(repo, "HEAD", replacedOnly)).length === replacedOnly.length;
  if (!isOwnUnchanged || !isReplacedUnchanged) return { ok: false, reason: CHANGED_SINCE };
  await putBack(repo, files);
  if (replaced !== undefined) await writeFrom(repo, replaced.commit, replaced.files);
  return { ok: true };
}

/** The files that still hold what `commit` has: its version, or none where it has none. */
async function unchangedSince(repo: string, commit: string, files: readonly string[]): Promise<string[]> {
  if (files.length === 0) return [];
  const written = await objectsAt(repo, commit, files);
  const now = await workingObjects(repo, files);
  return files.filter((rel) => objectIdOf(written.get(rel)) === now.get(rel));
}

/** Puts files back as they are in the branch, removing any the branch doesn't have. */
async function putBack(repo: string, files: readonly string[]) {
  if (files.length === 0) return;
  const head = await objectsAt(repo, "HEAD", files);
  const restored = files.filter((rel) => head.get(rel) !== ABSENT);
  if (restored.length > 0)
    await git(repo, [LITERAL, "restore", "--source=HEAD", "--worktree", "--", ...restored]);
  const added = files.filter((rel) => head.get(rel) === ABSENT);
  await Promise.all(added.map((rel) => rm(path.join(repo, rel), { force: true })));
}

/** Writes the variant at `commit`'s version of `files` into the working tree; the ones written. */
async function writeFrom(repo: string, commit: string, files: readonly string[]): Promise<string[]> {
  const written = await writtenFiles(repo, commit, files);
  if (written.length > 0)
    await git(repo, [LITERAL, "restore", `--source=${commit}`, "--worktree", "--", ...written]);
  return written;
}

/** The object id in an `objectsAt` entry, or `ABSENT`. */
const objectIdOf = (entry: string | undefined) => entry?.split(" ").at(-1) ?? ABSENT;

/** Each file's object id as it is in the working tree, or `ABSENT` where there is none. */
async function workingObjects(repo: string, files: readonly string[]): Promise<Map<string, string>> {
  const objects = new Map(files.map((rel) => [rel, ABSENT]));
  for (const rel of files) {
    if (!existsSync(path.join(repo, rel))) continue;
    objects.set(rel, (await git(repo, [LITERAL, "hash-object", "--", rel])).trim());
  }
  return objects;
}

/**
 * The files to write: a file neither the variant nor the working tree has (one an unused parent added and the
 * variant took out again) has nothing to write, and git refuses to restore it.
 */
async function writtenFiles(repo: string, commit: string, files: readonly string[]): Promise<string[]> {
  const target = await objectsAt(repo, commit, files);
  const present = await Promise.all(
    files.map((rel) =>
      lstat(path.join(repo, rel)).then(
        () => true,
        () => false,
      ),
    ),
  );
  return files.filter((rel, index) => target.get(rel) !== ABSENT || present[index]);
}

async function isBusy(repo: string): Promise<boolean> {
  for (const name of IN_PROGRESS) {
    const location = (await git(repo, ["rev-parse", "--git-path", name])).trim();
    if (existsSync(path.resolve(repo, location))) return true;
  }
  return false;
}

/** The files the branch has as none of `commits` has them: changed by the user since the variants were made. */
async function movedFiles(
  repo: string,
  commits: readonly string[],
  files: readonly string[],
): Promise<string[]> {
  const head = await objectsAt(repo, "HEAD", files);
  const known = await Promise.all(commits.map((commit) => objectsAt(repo, commit, files)));
  return files.filter((rel) => !known.some((objects) => objects.get(rel) === head.get(rel)));
}

/** Each file's mode and object id at `commit`, or `ABSENT` where the commit doesn't have it. */
async function objectsAt(
  repo: string,
  commit: string,
  files: readonly string[],
): Promise<Map<string, string>> {
  const out = await git(repo, [LITERAL, "ls-tree", "-r", "-z", commit, "--", ...files]);
  const objects = new Map(files.map((rel) => [rel, ABSENT]));
  for (const entry of out.split("\0")) {
    const [, mode, object, rel] = TREE_ENTRY.exec(entry) ?? [];
    if (mode !== undefined && object !== undefined && rel !== undefined)
      objects.set(rel, `${mode} ${object}`);
  }
  return objects;
}

async function dirtyFiles(repo: string, files: readonly string[]): Promise<string[]> {
  // With no paths, git would report every file.
  if (files.length === 0) return [];
  const status = await git(repo, [
    LITERAL,
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--ignored=matching",
    "--no-renames",
    "--",
    ...files,
  ]);
  return status
    .split("\0")
    .filter((entry) => entry !== "")
    .map((entry) => entry.slice(STATUS_PREFIX_LENGTH));
}

/** The files whose folders aren't plain folders in the working tree (a file or a symlink stands in the way). */
async function obstructedFiles(repo: string, files: readonly string[]): Promise<string[]> {
  const obstructed: string[] = [];
  for (const rel of files) {
    const folders = rel.split("/").slice(0, -1);
    for (let depth = 1; depth <= folders.length; depth++) {
      const stats = await lstat(path.join(repo, ...folders.slice(0, depth))).catch(() => undefined);
      if (stats === undefined) break;
      if (!stats.isDirectory()) {
        obstructed.push(rel);
        break;
      }
    }
  }
  return obstructed;
}
