import { randomUUID } from "node:crypto";
import { link, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isMissingFile } from "./missing-file.js";
import { isRunning } from "./process-exit.js";

const LOCK_FILE = "host.lock";
const PRIVATE_FILE = 0o600;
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
    const release = await claim(lock);
    if (release !== undefined) return release;
    const owner = await readOwner(lock);
    if (owner === undefined) continue;
    const isHeld = isHeldBy(owner);
    if (!isHeld && (await removeStaleLock(lock, owner))) continue;
    if (Date.now() >= giveUpAt) {
      throw new HostBusyError(
        `Another Codual preview host (process ${owner}) is still using this cache's simulators or harness. Stop it, then try again.`,
      );
    }
    // Another host taking over a stale lock is the one to wait for, once it has it.
    if (isHeld && !waited) onWait(owner);
    waited ||= isHeld;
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
const claim = async (lock: string) =>
  (await createLock(lock)) ? () => rm(lock, { force: true }) : undefined;

/**
 * Creates the lock holding `pid`, whole: written to a file of its own first, then linked into place, which fails when
 * a lock is already there, so no one reads it empty and mistakes it for stale. False when there's one already.
 */
export async function createLock(lock: string, pid = process.pid): Promise<boolean> {
  const written = `${lock}.${randomUUID()}`;
  await writeFile(written, String(pid), { mode: PRIVATE_FILE, flag: "wx" });
  try {
    await link(written, lock);
    return true;
  } catch (error) {
    if (!hasCode(error, "EEXIST")) throw error;
    return false;
  } finally {
    await rm(written, { force: true });
  }
}

/**
 * Removes a lock left by `deadOwner`, but never a fresh one taken in the meantime: only one process at a time does, by
 * holding a lock on the removal itself, so the lock can't change between being read and removed. False when another
 * process is removing it now.
 */
export async function removeStaleLock(lock: string, deadOwner: string): Promise<boolean> {
  const removal = `${lock}.removal`;
  if (!(await createLock(removal))) {
    const remover = await readOwner(removal);
    if (remover === undefined || isHeldBy(remover)) return false;
    // That process ended before it was done, so its lock is stale too.
    return (await removeStaleLock(removal, remover)) && removeStaleLock(lock, deadOwner);
  }
  try {
    // Checked again, as a new process can have the dead one's id.
    if ((await readOwner(lock)) === deadOwner && !isHeldBy(deadOwner)) await rm(lock, { force: true });
    return true;
  } finally {
    await rm(removal, { force: true });
  }
}

/** Whether the process a lock names is still running. */
const isHeldBy = (owner: string) => PID.test(owner) && isRunning(Number(owner));

/** Who holds the lock, or undefined if it was released while we looked. */
async function readOwner(lock: string): Promise<string | undefined> {
  try {
    return (await readFile(lock, "utf8")).trim();
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}
