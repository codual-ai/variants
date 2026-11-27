import { createHash } from "node:crypto";
import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { resolveInside } from "@codual/variants-core";
import { z } from "zod";
import { branchOf, throwAll } from "./drafts.js";
import { git } from "./git.js";
import { VARIANT_NUMBERS } from "./plan.js";
import { deleteBranch } from "./worktrees.js";

const REPO_ID_LENGTH = 12;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_PRUNE_DAYS = 14;

export interface Host {
  platform: NodeJS.Platform;
  env: Readonly<Record<string, string | undefined>>;
  home: string;
}

const thisHost = (): Host => ({ platform: process.platform, env: process.env, home: homedir() });

/** Where every repository's runs live: the user's cache folder, never inside a repository. */
export function runsRoot(host: Host = thisHost()): string {
  if (host.platform === "darwin") return path.join(host.home, "Library", "Caches", "codual-variants", "runs");
  const cache = host.env.XDG_CACHE_HOME;
  const base = cache !== undefined && path.isAbsolute(cache) ? cache : path.join(host.home, ".cache");
  return path.join(base, "codual-variants", "runs");
}

/** The folder holding one repository's runs, named by a short hash of the repository's real path. */
export function runsFolderFor(realRepo: string, host: Host = thisHost()): string {
  const id = createHash("sha256").update(realRepo).digest("hex").slice(0, REPO_ID_LENGTH);
  return path.join(runsRoot(host), id);
}

const RUN_ID = /^[0-9a-f]{8}$/;

const runRecordSchema = z.strictObject({ repo: z.string().min(1), baseCommit: z.string().min(1) });
export type RunRecord = z.infer<typeof runRecordSchema>;

// Kept beside the run folder, not in it, so the agent working in the run folder can't rewrite it.
const recordPath = (workDir: string, runId: string) => resolveInside(workDir, `${runId}.json`);

/** Records which repository and base commit a run used, so `pruneRuns` can clean up after it later. */
export async function writeRunRecord(workDir: string, runId: string, record: RunRecord) {
  await writeFile(recordPath(workDir, runId), JSON.stringify(record), { mode: 0o600 });
}

/**
 * Removes run folders last changed more than `olderThanDays` ago, under `root` (every repository's runs by
 * default), and returns how many it removed. For each, git forgets its worktrees and loses the branches of
 * variants that were never accepted (still at the base commit); accepted variants keep theirs. It goes on past a
 * failure and then throws one error listing every failure.
 */
export async function pruneRuns({
  olderThanDays = DEFAULT_PRUNE_DAYS,
  root = runsRoot(),
}: {
  olderThanDays?: number;
  root?: string;
} = {}): Promise<number> {
  const cutoff = Date.now() - olderThanDays * DAY_MS;
  const errors: unknown[] = [];
  let removed = 0;
  for (const repoId of await folders(root)) {
    const repoFolder = resolveInside(root, repoId);
    for (const runId of (await folders(repoFolder)).filter((name) => RUN_ID.test(name))) {
      const runFolder = resolveInside(repoFolder, runId);
      if ((await stat(runFolder)).mtimeMs >= cutoff) continue;
      await pruneRun(repoFolder, runId).catch((error: unknown) => errors.push(error));
      removed += 1;
    }
  }
  throwAll(errors, "Some old runs couldn't be cleaned up.");
  return removed;
}

async function pruneRun(workDir: string, runId: string) {
  const record = await readRecord(workDir, runId);
  await rm(resolveInside(workDir, runId), { recursive: true, force: true });
  if (record !== undefined) {
    await git(record.repo, ["worktree", "prune"]);
    for (const number of VARIANT_NUMBERS) {
      const branch = branchOf(runId, number);
      const tip = await git(record.repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).then(
        (out) => out.trim(),
        () => undefined,
      );
      if (tip === record.baseCommit) await deleteBranch(record.repo, branch);
    }
  }
  await rm(recordPath(workDir, runId), { force: true });
}

async function readRecord(workDir: string, runId: string): Promise<RunRecord | undefined> {
  const text = await readFile(recordPath(workDir, runId), "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  return text === undefined ? undefined : runRecordSchema.parse(JSON.parse(text));
}

async function folders(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}
