import { constants } from "node:fs";
import { lstat, open, readdir, readFile, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { git } from "./git.js";
import type { FileChanges } from "./worktree-changes.js";

const FULL_COMMIT = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const COMMIT_PREFIX = /^[0-9a-f]{4,64}$/;
const REGULAR_FILE_MODE = "100644";
const COMMITTER = ["-c", "user.name=Codual Variants", "-c", "user.email=variants@localhost"];
// Never follow a symlink, and never block on a FIFO an agent left in place of a file.
export const SAFE_OPEN = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const MAX_DOT_GIT_BYTES = 4096;

/** A variant's worktree, with its git folder as Variance recorded it, never as the worktree now claims. */
export interface Worktree {
  dir: string;
  gitDir: string;
  /** The worktree's `.git` file as git wrote it; any other content means it was tampered with. */
  dotGit: string;
}

/** The full id of `commit` in `repo`. Only commit ids are taken, never refs or options, so nothing else can be named. */
export async function resolveCommit(repo: string, commit: string): Promise<string> {
  if (!COMMIT_PREFIX.test(commit)) throw new Error(`${JSON.stringify(commit)} isn't a commit id.`);
  // --quiet makes a missing commit fail without a message, so any failure here reads as a missing commit.
  const full = await git(repo, ["rev-parse", "--verify", "--quiet", `${commit}^{commit}`]).then(
    (out) => out.trim(),
    () => "",
  );
  if (!FULL_COMMIT.test(full)) throw new Error(`There is no commit ${commit} in the repository.`);
  return full;
}

/**
 * Adds a worktree at `dir` on a new branch from `baseCommit`, and records its git folder from the repository's
 * own list. It starts from the commit, never from the user's checkout, so uncommitted changes stay out.
 */
export async function addWorktree(
  repo: string,
  dir: string,
  branch: string,
  baseCommit: string,
): Promise<Worktree> {
  await git(repo, ["worktree", "add", "--quiet", "-b", branch, dir, baseCommit]);
  const realDir = await realpath(dir);
  const common = await realpath(
    path.resolve(repo, (await git(repo, ["rev-parse", "--git-common-dir"])).trim()),
  );
  const admin = path.join(common, "worktrees");
  for (const name of await readdir(admin)) {
    const gitDir = path.join(admin, name);
    const pointsAt = (await readFile(path.join(gitDir, "gitdir"), "utf8")).trim();
    const listed = await realpath(path.dirname(pointsAt)).catch(() => undefined);
    if (listed !== realDir) continue;
    return { dir: realDir, gitDir, dotGit: await readDotGit(realDir) };
  }
  throw new Error("git added the worktree but didn't list it.");
}

/** Why the worktree can't be trusted any more (its folder or `.git` file changed), or undefined when it can. */
export async function tamperedReason(worktree: Worktree): Promise<string | undefined> {
  const stats = await lstat(worktree.dir).catch(() => undefined);
  if (stats === undefined || !stats.isDirectory()) return "the variant's folder was replaced";
  const dotGit = await readDotGit(worktree.dir).catch(() => undefined);
  if (dotGit !== worktree.dotGit) return "the variant's .git file was changed; leave git to Codual";
  return undefined;
}

/** Runs git on the worktree through the git folder Variance recorded, so nothing in the worktree can redirect it. */
export function worktreeGit(worktree: Worktree, args: readonly string[], input = ""): Promise<string> {
  return git(worktree.dir, [`--git-dir=${worktree.gitDir}`, `--work-tree=${worktree.dir}`, ...args], input);
}

/**
 * Commits exactly the checked changes to the worktree's branch, from the texts the checks read rather than the
 * folder, so nothing the agent writes after the check can reach the branch.
 */
export async function commitChanges(worktree: Worktree, changes: FileChanges, message: string) {
  await worktreeGit(worktree, ["read-tree", "HEAD"]);
  for (const [rel, text] of changes) {
    if (text === null) {
      await worktreeGit(worktree, ["update-index", "--force-remove", "--", rel]);
      continue;
    }
    const blob = (await worktreeGit(worktree, ["hash-object", "-w", "--stdin"], text)).trim();
    await worktreeGit(worktree, ["update-index", "--add", "--cacheinfo", REGULAR_FILE_MODE, blob, rel]);
  }
  await worktreeGit(worktree, [...COMMITTER, "commit", "--no-verify", "--quiet", "-m", message]);
}

/** Removes the worktree; if git refuses (say, its `.git` file was changed), removes the folder and prunes git's record. */
export async function removeWorktree(repo: string, worktree: Worktree) {
  try {
    await git(repo, ["worktree", "remove", "--force", worktree.dir]);
  } catch {
    await rm(worktree.dir, { recursive: true, force: true });
    await git(repo, ["worktree", "prune"]);
  }
}

/** Deletes the branch; one that is already gone counts as deleted. */
export async function deleteBranch(repo: string, branch: string) {
  const exists = await git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).then(
    () => true,
    () => false,
  );
  if (exists) await git(repo, ["branch", "-D", branch]);
}

async function readDotGit(dir: string): Promise<string> {
  const handle = await open(path.join(dir, ".git"), SAFE_OPEN);
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || stats.size > MAX_DOT_GIT_BYTES)
      throw new Error("The .git entry isn't a small file.");
    return await handle.readFile("utf8");
  } finally {
    await handle.close();
  }
}
