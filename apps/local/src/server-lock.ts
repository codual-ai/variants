import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { runsFolderFor } from "@codual/variants-runner";
import { isCode } from "./session-file.js";

const LOCK_FILE = "server.lock";
const PRIVATE_FILE = 0o600;
const PRIVATE_FOLDER = 0o700;
/** How long a lock with no pid in it yet counts as being written, rather than left behind. */
export const WRITING_GRACE_MS = 5_000;

/** Where a repository's one Codual server claims the project: beside its runs in the cache folder. */
export const lockFileFor = (realRepo: string) => path.join(runsFolderFor(realRepo), LOCK_FILE);

/**
 * Claims the project for this process's server, by creating `file` holding its pid, so two servers starting at once
 * can't both run. A lock left by a process that is gone is taken over, by one claimant only. Returns how to let go of
 * it, or `undefined` when another process holds it or is claiming it.
 */
export async function claimServer(
  file: string,
  pid = process.pid,
): Promise<(() => Promise<void>) | undefined> {
  await mkdir(path.dirname(file), { recursive: true, mode: PRIVATE_FOLDER });
  const release = () => releaseServer(file, pid);
  if (await createLock(file, pid)) return release;
  const held = await readFile(file, "utf8").catch(() => undefined);
  if (held === undefined) return (await createLock(file, pid)) ? release : undefined;
  if (!(await isStale(file, held))) return undefined;
  return (await takeOver(file, held)) && (await createLock(file, pid)) ? release : undefined;
}

/**
 * Creates the lock holding `pid`, whole: written to a file of its own first, then linked into place, which fails
 * when a lock is already there. False then.
 */
async function createLock(file: string, pid: number): Promise<boolean> {
  const written = `${file}.${randomUUID()}`;
  await writeFile(written, String(pid), { mode: PRIVATE_FILE, flag: "wx" });
  try {
    await link(written, file);
    return true;
  } catch (error) {
    if (isCode(error, "EEXIST")) return false;
    throw error;
  } finally {
    await rm(written, { force: true });
  }
}

/** Whether the lock holding `held` was left by a process that is gone; one with no pid yet is being written. */
async function isStale(file: string, held: string): Promise<boolean> {
  const holder = Number(held);
  if (held.trim() !== "" && Number.isInteger(holder) && holder > 0) return !isAlive(holder);
  const written = await stat(file).catch(() => undefined);
  return written !== undefined && Date.now() - written.mtimeMs > WRITING_GRACE_MS;
}

/**
 * Moves a stale lock aside, which only one claimant can do. When the lock moved is no longer the stale one (another
 * claimant took over first), it goes back, and this claimant holds nothing.
 */
async function takeOver(file: string, stale: string): Promise<boolean> {
  const aside = `${file}.${randomUUID()}.stale`;
  try {
    await rename(file, aside);
  } catch (error) {
    if (isCode(error, "ENOENT")) return true;
    throw error;
  }
  const moved = await readFile(aside, "utf8").catch(() => undefined);
  if (moved !== stale) await link(aside, file).catch(() => undefined);
  await rm(aside, { force: true });
  return moved === stale;
}

/**
 * Waits for everything stopping to settle, then lets go of the lock, so a new server never starts beside one still
 * stopping. Resolves with why any of them failed.
 */
export async function releaseAfter(
  stopping: readonly Promise<unknown>[],
  release: () => Promise<void>,
): Promise<unknown[]> {
  const results = await Promise.allSettled(stopping);
  await release();
  return results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
}

/** Lets go of the lock if this process still holds it, so a newer server's lock stays. */
async function releaseServer(file: string, pid: number) {
  const holder = await readFile(file, "utf8").catch(() => undefined);
  if (holder === String(pid)) await rm(file, { force: true });
}

/** Whether a process with this pid is running; one this user may not signal is running too. */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return isCode(error, "EPERM");
  }
}
