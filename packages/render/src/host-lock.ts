import { randomUUID } from "node:crypto";
import { link, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isMissingFile } from "./missing-file.js";

const LOCK_FILE = "host.lock";
const PID = /^\d+$/;
const WAIT_MS = 60_000;
const POLL_MS = 500;

export interface LockWait {
  /** How long to wait for another host to let go, in milliseconds; then the lock fails. */
  waitMs?: number;
  pollMs?: number;
  /** Told once, when another host holds the lock and this one starts waiting. */
  onWait?: (owner: string) => void;
  /** Stops the wait, as stopping a renderer that is still starting does. */
  signal?: AbortSignal;
}

/** For a command that should refuse at once rather than wait, such as clean. */
export const NO_WAIT: LockWait = { waitMs: 0 };

const sayWaiting = (owner: string) =>
  console.error(`Waiting for another Codual preview host (process ${owner}) to finish…`);

/** Another running host kept the lock for the whole wait, so this one couldn't start. */
export class HostBusyError extends Error {}

const hasCode = (error: unknown, code: string) =>
  error instanceof Error && "code" in error && error.code === code;

/**
 * Claims the harness for this process, so two hosts never write into it at once. While another running host holds
 * it, waits up to `waitMs` for that host to let go. Returns the release.
 */
export async function lockHarness(
  root: string,
  { waitMs = WAIT_MS, pollMs = POLL_MS, onWait = sayWaiting, signal }: LockWait = {},
): Promise<() => Promise<void>> {
  const lock = path.join(root, LOCK_FILE);
  const giveUpAt = Date.now() + waitMs;
  let waited = false;
  for (;;) {
    signal?.throwIfAborted();
    const release = await claim(root, lock);
    if (release !== undefined) return release;
    const owner = await readOwner(lock);
    if (owner === undefined) continue;
    if (!PID.test(owner) || !isRunning(Number(owner))) {
      await reclaimStaleLock(lock, owner);
      continue;
    }
    if (Date.now() >= giveUpAt) {
      throw new HostBusyError(
        `Another Codual preview host (process ${owner}) is still using this cache's simulators or harness. Stop it, then try again.`,
      );
    }
    if (!waited) onWait(owner);
    waited = true;
    await delay(Math.min(pollMs, Math.max(0, giveUpAt - Date.now())), undefined, { signal }).catch(
      (error: unknown) => {
        // The abort's own reason says why the wait stopped; the timer's only says it was aborted.
        signal?.throwIfAborted();
        throw error;
      },
    );
  }
}

/** Takes the lock if no one holds it; undefined when someone does. */
async function claim(root: string, lock: string): Promise<(() => Promise<void>) | undefined> {
  // The lock appears with its process id already in it (a hard link can't overwrite), so another host never
  // reads it empty and mistakes it for stale.
  const claimed = path.join(root, `${LOCK_FILE}.${randomUUID()}`);
  await writeFile(claimed, String(process.pid));
  try {
    await link(claimed, lock);
    return () => rm(lock, { force: true });
  } catch (error) {
    if (!hasCode(error, "EEXIST")) throw error;
    return undefined;
  } finally {
    await rm(claimed, { force: true });
  }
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
