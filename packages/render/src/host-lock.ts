import { randomUUID } from "node:crypto";
import { link, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { isMissingFile } from "./missing-file.js";

const LOCK_FILE = "host.lock";
const PID = /^\d+$/;

const hasCode = (error: unknown, code: string) =>
  error instanceof Error && "code" in error && error.code === code;

/** Claims the harness for this process, so two hosts never write into it at once. Returns the release. */
export async function lockHarness(root: string): Promise<() => Promise<void>> {
  const lock = path.join(root, LOCK_FILE);
  // The lock appears with its process id already in it (a hard link can't overwrite), so another host never
  // reads it empty and mistakes it for stale.
  const claim = path.join(root, `${LOCK_FILE}.${randomUUID()}`);
  await writeFile(claim, String(process.pid));
  try {
    await link(claim, lock);
    return () => rm(lock, { force: true });
  } catch (error) {
    if (!hasCode(error, "EEXIST")) throw error;
  } finally {
    await rm(claim, { force: true });
  }
  const owner = await readOwner(lock);
  if (owner !== undefined && PID.test(owner) && isRunning(Number(owner))) {
    throw new Error(
      `Another Variance render host (process ${owner}) is using this cache's simulators or harness. Stop it, then try again.`,
    );
  }
  if (owner !== undefined) await reclaimStaleLock(lock, owner);
  return lockHarness(root);
}

/**
 * Removes a lock left by `deadOwner`, but never a fresh lock another host took in the meantime. The lock is
 * moved aside under a unique name first, which only one process can do; if what was moved turns out to be
 * someone else's new lock, it is put back.
 */
export async function reclaimStaleLock(lock: string, deadOwner: string): Promise<void> {
  const tomb = `${lock}.stale.${randomUUID()}`;
  try {
    await rename(lock, tomb);
  } catch (error) {
    if (isMissingFile(error)) return;
    throw error;
  }
  try {
    const moved = (await readFile(tomb, "utf8")).trim();
    if (moved !== deadOwner)
      await link(tomb, lock).catch((error: unknown) => {
        // Someone claimed the lock again in the moment it was aside; theirs stands.
        if (!hasCode(error, "EEXIST")) throw error;
      });
  } finally {
    await rm(tomb, { force: true });
  }
}

/** Who holds the lock, or undefined if it was released while we looked. */
async function readOwner(lock: string): Promise<string | undefined> {
  try {
    return (await readFile(lock, "utf8")).trim();
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return hasCode(error, "EPERM");
  }
}
