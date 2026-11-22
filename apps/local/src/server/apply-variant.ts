import { existsSync } from "node:fs";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { git } from "@variance/runner";
import { changedFiles, LITERAL } from "./repo.js";

export type ApplyResult = { ok: true; files: readonly string[] } | { ok: false; reason: string };

export interface ApplyRequest {
  repo: string;
  /** The commits the variant grew through, oldest first: the tree's own, then each variant it came from. */
  chain: readonly [string, ...string[]];
  /** The variant's commit. */
  commit: string;
  /** The commit of a variant used before, whose files must be committed or undone first. */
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
 * (so committing a used variant and refining it again works), and none may have uncommitted changes, nor the files
 * of an `earlier` variant used and not yet committed. Refuses during a merge, rebase or cherry-pick, and when a file
 * or symlink stands where a folder goes. No other file is touched.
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
  if (files.length === 0) return { ok: false, reason: "This variant changes nothing to apply." };
  const obstructed = await obstructedFiles(repo, files);
  if (obstructed.length > 0) {
    return { ok: false, reason: `Something in your folder is where ${listed(obstructed)} would go.` };
  }
  const moved = await movedFiles(repo, [...chain, commit], files);
  if (moved.length > 0) {
    return {
      ok: false,
      reason: `${listed(moved)} changed in your branch since these variants were made, so Variance won't overwrite it.`,
    };
  }
  const earlierFiles = earlier === undefined ? [] : await changedFiles(repo, chain[0], earlier);
  const dirty = await dirtyFiles(repo, [...new Set([...files, ...earlierFiles])]);
  if (dirty.length > 0) {
    return {
      ok: false,
      reason: `You have uncommitted changes to ${listed(dirty)}. Commit or stash them, then use this variant again.`,
    };
  }
  const written = await writtenFiles(repo, commit, files);
  if (written.length > 0)
    await git(repo, [LITERAL, "restore", `--source=${commit}`, "--worktree", "--", ...written]);
  return { ok: true, files: written };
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
