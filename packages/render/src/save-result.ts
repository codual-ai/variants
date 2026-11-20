import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RenderResult } from "./job.js";

/**
 * Writes a variant's PNG to `<out>/<variantId>.png`, or, if it failed, removes the PNG an earlier run left
 * there, so an old image never passes for this run's. Returns the file's path.
 */
export async function saveResult(result: RenderResult, out: string): Promise<string> {
  const file = path.join(out, `${result.variantId}.png`);
  if ("png" in result) await writeFile(file, result.png);
  else await rm(file, { force: true });
  return file;
}
