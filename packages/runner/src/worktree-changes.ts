import { open } from "node:fs/promises";
import path from "node:path";
import { type Platform, resolveInside } from "@codual/variants-core";
import { forbiddenReason, outsideSelectionReason } from "./allowed-paths.js";
import { SAFE_OPEN, tamperedReason, type Worktree, worktreeGit } from "./worktrees.js";

/** A screen file is never this large; anything bigger is refused rather than read. */
const MAX_FILE_BYTES = 1024 * 1024;
const NOT_A_FILE = "only regular files can change, not symlinks or folders";

// Each entry of `git status --porcelain=v1 -z` is two status letters, a space and the path.
const STATUS_PREFIX_LENGTH = 3;
// Untracked, ignored or newly added: a file the base doesn't have.
const NEW_FILE_STATUS = /^(\?\?|!!|A.)$/;

/** A variant's changes against the base: each changed file's new text, or null when it was deleted. */
export type FileChanges = ReadonlyMap<string, string | null>;

export type WorktreeChanges =
  | { readonly ok: true; readonly files: FileChanges }
  | { readonly ok: false; readonly reasons: readonly [string, ...string[]] };

export interface ChangeRules {
  baseCommit: string;
  platform: Platform;
  /** The selection's source files; only these change, plus new files beside them. */
  screenFiles: readonly string[];
}

/**
 * Everything the agent changed in a variant's worktree since the base commit, including untracked and ignored
 * files, or the reasons it can't be accepted: a file outside the allow-list or the selection, a symlink or other
 * non-file, a file too large to be a screen, a commit the agent made itself, or a tampered worktree.
 */
export async function readChanges(worktree: Worktree, rules: ChangeRules): Promise<WorktreeChanges> {
  const { baseCommit, platform, screenFiles } = rules;
  const tampered = await tamperedReason(worktree);
  if (tampered !== undefined) return refused([tampered]);
  const head = (await worktreeGit(worktree, ["rev-parse", "HEAD"])).trim();
  if (head !== baseCommit) return refused(["the worktree has new commits; leave committing to Codual"]);
  const status = await worktreeGit(worktree, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--ignored=matching",
    "--no-renames",
  ]);
  const entries = status.split("\0").filter((entry) => entry.length > STATUS_PREFIX_LENGTH);
  const reasons: string[] = [];
  const files = new Map<string, string | null>();
  for (const entry of entries) {
    const rel = entry.slice(STATUS_PREFIX_LENGTH);
    const isNew = NEW_FILE_STATUS.test(entry.slice(0, 2));
    const forbidden = forbiddenReason(platform, rel) ?? outsideSelectionReason(rel, isNew, screenFiles);
    if (forbidden !== undefined) {
      reasons.push(`${rel}: ${forbidden}`);
      continue;
    }
    const file = await readScreenFile(worktree.dir, rel);
    if (file.state === "refused") reasons.push(`${rel}: ${file.reason}`);
    else files.set(rel, file.state === "deleted" ? null : file.text);
  }
  if (reasons.length > 0) return refused(reasons);
  if (files.size === 0) return refused(["nothing changed in the variant's folder"]);
  return { ok: true, files };
}

type ScreenFile =
  | { state: "changed"; text: string }
  | { state: "deleted" }
  | { state: "refused"; reason: string };

async function readScreenFile(worktree: string, rel: string): Promise<ScreenFile> {
  try {
    resolveInside(worktree, rel);
  } catch (error) {
    return { state: "refused", reason: error instanceof Error ? error.message : String(error) };
  }
  // Opened without following a symlink and read through the same handle, so the file can't be swapped between
  // the check and the read.
  const handle = await open(path.join(worktree, rel), SAFE_OPEN).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return "deleted" as const;
    if (error instanceof Error && "code" in error && error.code === "ELOOP") return "symlink" as const;
    throw error;
  });
  if (handle === "deleted") return { state: "deleted" };
  if (handle === "symlink") return { state: "refused", reason: NOT_A_FILE };
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) return { state: "refused", reason: NOT_A_FILE };
    if (stats.size > MAX_FILE_BYTES)
      return { state: "refused", reason: "it is too large to be a screen file" };
    return { state: "changed", text: await handle.readFile("utf8") };
  } finally {
    await handle.close();
  }
}

function refused(reasons: readonly string[]): WorktreeChanges {
  const [first, ...rest] = reasons;
  if (first === undefined) throw new Error("A refusal needs at least one reason.");
  return { ok: false, reasons: [first, ...rest] };
}
