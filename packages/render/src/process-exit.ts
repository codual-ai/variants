import { setTimeout as delay } from "node:timers/promises";

const EXIT_POLL_MS = 250;

/** When process `pid` ended, in milliseconds since 1970, looked for every EXIT_POLL_MS until `signal` aborts. */
export async function waitForExit(pid: number, signal: AbortSignal): Promise<number> {
  while (isRunning(pid)) await delay(EXIT_POLL_MS, undefined, { signal });
  return Date.now();
}

/** Whether a process with this pid is running; one this user may not signal is running too. */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
}
