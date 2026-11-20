import { link, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const LOCK_FILE = "host.lock";
const PID = /^\d+$/;

/** Claims the harness for this process, so two hosts never write into it at once. Returns the release. */
export async function lockHarness(root: string): Promise<() => Promise<void>> {
  const lock = path.join(root, LOCK_FILE);
  // The lock appears with its process id already in it (a hard link can't overwrite), so another host never
  // reads it empty and mistakes it for stale.
  const claim = path.join(root, `${LOCK_FILE}.${process.pid}`);
  await writeFile(claim, String(process.pid));
  try {
    await link(claim, lock);
    return () => rm(lock, { force: true });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  } finally {
    await rm(claim, { force: true });
  }
  const owner = (await readFile(lock, "utf8")).trim();
  if (PID.test(owner) && isRunning(Number(owner))) {
    throw new Error(
      `Another Variance render host (process ${owner}) is using the harness. Stop it, then try again.`,
    );
  }
  // The process that held the lock has gone, so the lock is stale.
  await rm(lock, { force: true });
  return lockHarness(root);
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
}
