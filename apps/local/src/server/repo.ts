import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { git } from "@codual/variants-runner";

/** Pathspecs read as plain paths, never as patterns or magic, so a file name can't widen what git touches. */
export const LITERAL = "--literal-pathspecs";

export async function headCommit(repo: string): Promise<string> {
  return (await git(repo, ["rev-parse", "--verify", "HEAD"])).trim();
}

/** What `currentBranch` gives when no branch is checked out. */
export const DETACHED = "HEAD";

/** The checked-out branch's name, or `DETACHED` when none is checked out. */
export async function currentBranch(repo: string): Promise<string> {
  const name = await git(repo, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "");
  return name.trim() || DETACHED;
}

export async function branchCommit(repo: string, branch: string): Promise<string> {
  return (await git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).trim();
}

/** Moves a branch from commit `from` to `to`; refused when it has moved since. */
export async function moveBranch(repo: string, branch: string, from: string, to: string) {
  await git(repo, ["update-ref", `refs/heads/${branch}`, to, from]);
}

/** Deletes a branch at `commit`; refused when it has moved since. */
export async function deleteBranchAt(repo: string, branch: string, commit: string) {
  await git(repo, ["update-ref", "-d", `refs/heads/${branch}`, commit]);
}

/** Whether `branch` holds `commit`; false too when it's gone. */
export async function branchHas(repo: string, branch: string, commit: string): Promise<boolean> {
  return git(repo, ["merge-base", "--is-ancestor", commit, `refs/heads/${branch}`]).then(
    () => true,
    () => false,
  );
}

/** The files that differ between two commits, or, with `paths`, which of those do. */
export async function changedFiles(
  repo: string,
  from: string,
  to: string,
  paths: readonly string[] = [],
): Promise<string[]> {
  const pathspec = paths.length === 0 ? [] : ["--", ...paths];
  const out = await git(repo, [LITERAL, "diff", "--name-only", "-z", "--no-renames", from, to, ...pathspec]);
  return out.split("\0").filter((rel) => rel !== "");
}

/** A file's text at a commit, or undefined when the commit doesn't have it. */
export async function fileAt(repo: string, commit: string, rel: string): Promise<string | undefined> {
  return git(repo, ["cat-file", "blob", `${commit}:${rel}`]).catch(() => undefined);
}

/** A file's text in the working folder, uncommitted edits and all, or undefined when it isn't there. */
export const workingFile = (repo: string, rel: string): Promise<string | undefined> =>
  readFile(path.join(repo, rel), "utf8").catch(() => undefined);

/**
 * What the working folder holds now, as a name that changes whenever a file in it does: its commit, and when each
 * file that differs from it was last written.
 */
export async function workingRevision(repo: string): Promise<string> {
  const changed = await git(repo, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--no-renames",
  ]);
  const entries = changed.split("\0").filter((entry) => entry !== "");
  const written = await Promise.all(
    // Each entry is two status letters, a space and the path; a deleted file has no time.
    entries.map((entry) =>
      stat(path.join(repo, entry.slice(3))).then(
        ({ mtimeMs }) => mtimeMs,
        () => null,
      ),
    ),
  );
  return createHash("sha256")
    .update(JSON.stringify([await headCommit(repo), entries, written]))
    .digest("hex");
}

/** The patch between two commits, for reading. */
export function patch(repo: string, from: string, to: string): Promise<string> {
  return git(repo, ["diff", "--no-color", "--no-ext-diff", from, to]);
}

/** The real path of the git repository `dir` is in. */
export async function gitRoot(dir: string): Promise<string> {
  const root = await git(dir, ["rev-parse", "--show-toplevel"]).catch(() => {
    throw new Error(
      "Run Codual Variants in your app's git repository: it keeps each variant on its own branch.",
    );
  });
  return realpath(root.trim());
}
