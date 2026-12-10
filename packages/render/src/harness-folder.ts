import { mkdir, readdir, readFile, rm, rmdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveInside } from "@codual/variants-core";
import { isMissingFile } from "./missing-file.js";

export type HarnessFiles = ReadonlyMap<string, string | Uint8Array>;

/** The platforms that have a harness template. */
export type HarnessPlatform = "swiftui" | "rn" | "compose";

/**
 * The folder of a platform's harness template. This file is always one folder below its package's root, as source
 * (`src/`), built (`dist/`) or bundled into the `variants` command (whose build copies the templates in), so the
 * templates are always at `../harness/`.
 */
export function harnessTemplate(platform: HarnessPlatform): string {
  return fileURLToPath(new URL(`../harness/${platform}/`, import.meta.url));
}

/**
 * Makes `folder` hold exactly `files`: writes what changed and removes what a previous job or variant left
 * behind, empty folders included. Unchanged files are left alone, so a file watcher only sees real changes. Every path goes through
 * `resolveInside`, so nothing is written or removed outside the folder.
 */
export async function syncFolder(folder: string, files: HarnessFiles): Promise<void> {
  await mkdir(folder, { recursive: true });
  // On a disk that ignores case, `Paywall.tsx` written over `paywall.tsx` keeps the old name, so comparing
  // exact names would delete the file just written. On a case-sensitive disk the old name is stale.
  const fileKey = (await caseRule(folder)) ? (location: string) => location.toLowerCase() : String;
  const wanted = new Set<string>();
  for (const [rel, contents] of files) wanted.add(fileKey(await writeInside(folder, rel, contents)));
  for (const rel of await filesUnder(folder)) {
    const target = resolveInside(folder, rel);
    if (!wanted.has(fileKey(target))) await rm(target, { force: true });
  }
  await removeEmptyFolders(folder);
}

/** Removes the folders under `folder` left empty, deepest first, so a parent emptied by its children goes too. */
async function removeEmptyFolders(folder: string): Promise<void> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort((left, right) => right.length - left.length);
  for (const location of folders) {
    if ((await readdir(location)).length === 0) await rmdir(location);
  }
}

const CASE_PROBE = "case-probe-A";
// Probed once per folder, so the file watcher doesn't see a probe on every variant.
const caseRules = new Map<string, Promise<boolean>>();

function caseRule(folder: string): Promise<boolean> {
  const known = caseRules.get(folder) ?? ignoresCase(folder);
  caseRules.set(folder, known);
  return known;
}

/** Whether the disk under `folder` treats names that differ only by case as one file. */
async function ignoresCase(folder: string): Promise<boolean> {
  const probe = path.join(folder, CASE_PROBE);
  await writeFile(probe, "");
  try {
    await stat(path.join(folder, CASE_PROBE.toLowerCase()));
    return true;
  } catch (error) {
    if (isMissingFile(error)) return false;
    throw error;
  } finally {
    await rm(probe, { force: true });
  }
}

/** Writes one file inside `folder` unless it already holds `contents`, and returns its real path. */
export async function writeInside(
  folder: string,
  rel: string,
  contents: string | Uint8Array,
): Promise<string> {
  const target = resolveInside(folder, rel);
  if (await hasContents(target, contents)) return target;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, contents);
  return target;
}

async function hasContents(target: string, contents: string | Uint8Array): Promise<boolean> {
  try {
    const current = await readFile(target);
    return current.equals(typeof contents === "string" ? Buffer.from(contents) : contents);
  } catch (error) {
    if (isMissingFile(error)) return false;
    throw error;
  }
}

/** Every file under `folder`, relative to it. Symlinks are listed, never followed. */
async function filesUnder(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));
}
