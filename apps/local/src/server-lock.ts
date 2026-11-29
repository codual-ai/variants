import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { runsFolderFor } from "@codual/variants-runner";
import { isCode } from "./session-file.js";

const LOCK_FILE = "server.lock";
const PRIVATE_FILE = 0o600;
const PRIVATE_FOLDER = 0o700;

/** Where a repository's one Codual server claims the project: beside its runs in the cache folder. */
export const lockFileFor = (realRepo: string) => path.join(runsFolderFor(realRepo), LOCK_FILE);

/**
 * Claims the project for this process's server, by creating `file` holding its pid, so two servers starting at once
 * can't both run. A lock left by a process that is gone is taken over. Returns how to let go of it, or `undefined`
 * when a running process holds it.
 */
export async function claimServer(
  file: string,
  pid = process.pid,
): Promise<(() => Promise<void>) | undefined> {
  await mkdir(path.dirname(file), { recursive: true, mode: PRIVATE_FOLDER });
  const release = () => releaseServer(file, pid);
  if (await createLock(file, pid)) return release;
  const holder = Number(await readFile(file, "utf8").catch(() => ""));
  if (Number.isInteger(holder) && holder > 0 && isAlive(holder)) return undefined;
  // Its holder is gone, so take it over; if another process takes it over first, that one holds it.
  await rm(file, { force: true });
  return (await createLock(file, pid)) ? release : undefined;
}

/** Creates the lock holding `pid`; false when one is already there. */
async function createLock(file: string, pid: number): Promise<boolean> {
  try {
    await writeFile(file, String(pid), { mode: PRIVATE_FILE, flag: "wx" });
    return true;
  } catch (error) {
    if (isCode(error, "EEXIST")) return false;
    throw error;
  }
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
