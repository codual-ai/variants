import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const SKIPPED_FOLDERS = new Set(["node_modules", ".git"]);
const MAX_FILES = 2_000;
const MAX_FILE_BYTES = 1_000_000;
const UTF8 = new TextDecoder("utf-8", { fatal: true });

export interface FolderFiles {
  /** Path (relative, with forward slashes) to text. */
  files: Record<string, string>;
  /** Files left out: symlinks, binary files and files over 1 MB. */
  skipped: string[];
}

/** Reads every text file under `folder`, leaving out node_modules, .git, symlinks, binaries and large files. */
export async function readFolder(folder: string): Promise<FolderFiles> {
  const found: FolderFiles = { files: {}, skipped: [] };
  await readInto(folder, "", found, { count: 0 });
  return found;
}

async function readInto(folder: string, prefix: string, found: FolderFiles, read: { count: number }) {
  const entries = await readdir(path.join(folder, prefix), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIPPED_FOLDERS.has(entry.name)) await readInto(folder, rel, found, read);
      continue;
    }
    const text = entry.isFile() ? await readText(path.join(folder, rel)) : undefined;
    if (text === undefined) {
      found.skipped.push(rel);
      continue;
    }
    read.count += 1;
    if (read.count > MAX_FILES)
      throw new Error(`${folder} has more than ${MAX_FILES} files; point at the screen's own folder.`);
    found.files[rel] = text;
  }
}

/** The file's text, or undefined if it is too large or not UTF-8 text. */
async function readText(file: string): Promise<string | undefined> {
  if ((await stat(file)).size > MAX_FILE_BYTES) return undefined;
  const bytes = await readFile(file);
  if (bytes.includes(0)) return undefined;
  try {
    return UTF8.decode(bytes);
  } catch {
    return undefined;
  }
}

/** Each subfolder of `folder` is one variant, named after the subfolder, holding its changed files. */
export async function readVariants(folder: string): Promise<Array<{ id: string } & FolderFiles>> {
  const entries = await readdir(folder, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  return Promise.all(names.sort().map(async (id) => ({ id, ...(await readFolder(path.join(folder, id))) })));
}
