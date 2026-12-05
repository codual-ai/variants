import { open } from "node:fs/promises";
import { isMissingFile } from "./missing-file.js";

/** How many of the app's last lines go with its crash. */
const LAST_LINES = 20;
/** How much of the end of its output is read for them, so a chatty app's output is never read whole. */
const TAIL_BYTES = 16 * 1024;

/** The last lines the app printed to `file`, oldest first; none when it printed nothing or the file is gone. */
export async function lastPrintedLines(file: string): Promise<string[]> {
  const handle = await open(file, "r").catch((error: unknown) => {
    if (isMissingFile(error)) return undefined;
    throw error;
  });
  if (handle === undefined) return [];
  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - TAIL_BYTES);
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - start), 0, size - start, start);
    const lines = buffer.subarray(0, bytesRead).toString("utf8").split(/\r?\n/);
    // A read that starts mid-file starts mid-line, so its first line is partial.
    const whole = start > 0 ? lines.slice(1) : lines;
    return whole.filter((line) => line.trim() !== "").slice(-LAST_LINES);
  } finally {
    await handle.close();
  }
}
