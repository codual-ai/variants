import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { isRelativePath } from "@codual/variants-render";
import { git } from "@codual/variants-runner";
import { LITERAL } from "./repo.js";
import { isAppFolder } from "./swift-sources.js";

const CATALOG_FOLDER = /\.xcassets$/;
// App icons never show in a screen, and a catalog that holds only them is left out.
const APP_ICON_FOLDER = /\.appiconset$/;
const CATALOG_CONTENTS = "Contents.json";
const LIST_FILES = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
const BYTES_PER_MB = 1024 * 1024;
const MAX_ASSET_BYTES = 100 * BYTES_PER_MB;

/** An asset file a preview carries: where it is, and its size and change time, which name its contents cheaply. */
export interface AssetFile {
  path: string;
  location: string;
  size: number;
  modifiedMs: number;
}

// A file deleted since git listed it, or a broken or looping symlink on the way.
const UNREACHABLE: ReadonlySet<unknown> = new Set(["ENOENT", "ELOOP"]);

const skippedCatalogs = new Set<string>();
// The bytes last read, shared by every render of the same assets, so only one copy is held.
let lastRead: { key: string; bytes: Promise<Record<string, Uint8Array>> } | undefined;

/**
 * The files of the app's asset catalogs in the working tree, for a SwiftUI screen's preview. Catalogs whose
 * total would pass `maxBytes` are left out, with a message saying so.
 */
export async function assetCatalogFiles(
  repo: string,
  screenFile: string,
  maxBytes = MAX_ASSET_BYTES,
): Promise<AssetFile[]> {
  const realRepo = await realpath(repo);
  const assets: AssetFile[] = [];
  let total = 0;
  for (const [catalog, files] of appCatalogs(await appFiles(repo, appFolderOf(screenFile)))) {
    const found = await plainFiles(realRepo, files);
    const bytes = found.reduce((sum, file) => sum + file.size, 0);
    if (total + bytes > maxBytes) {
      reportSkipped(repo, catalog, maxBytes);
      continue;
    }
    total += bytes;
    assets.push(...found);
  }
  return assets;
}

/** The assets' bytes, path to contents; the same assets asked for again share one read. */
export function readAssets(files: readonly AssetFile[]): Promise<Record<string, Uint8Array>> {
  const key = JSON.stringify(files);
  if (lastRead?.key === key) return lastRead.bytes;
  const read = { key, bytes: readAll(files) };
  lastRead = read;
  read.bytes.catch(() => {
    if (lastRead === read) lastRead = undefined;
  });
  return read.bytes;
}

async function readAll(files: readonly AssetFile[]): Promise<Record<string, Uint8Array>> {
  const bytes: Record<string, Uint8Array> = {};
  for (const file of files) bytes[file.path] = await readFile(file.location);
  return bytes;
}

/**
 * The catalogs among the app's files, each with its files: those in app folders (not third-party, build or test
 * ones), without app icons, and only catalogs left holding more than their own Contents.json.
 */
function appCatalogs(files: readonly string[]): Map<string, string[]> {
  const catalogs = new Map<string, string[]>();
  for (const rel of files) {
    const catalog = catalogOf(rel);
    if (catalog === undefined) continue;
    const inside = catalogs.get(catalog) ?? [];
    inside.push(rel);
    catalogs.set(catalog, inside);
  }
  const holdsAssets = ([catalog, inside]: [string, string[]]) =>
    inside.some((rel) => rel !== `${catalog}/${CATALOG_CONTENTS}`);
  return new Map([...catalogs].filter(holdsAssets).sort(([left], [right]) => left.localeCompare(right)));
}

/**
 * The catalog folder a file is in, unless it is outside the app's own folders, in an app icon set, or a path a
 * render job refuses (hidden, such as `.DS_Store`, or too long).
 */
function catalogOf(rel: string): string | undefined {
  if (!isRelativePath(rel)) return undefined;
  const parts = rel.split("/");
  const end = parts.findIndex((part) => CATALOG_FOLDER.test(part)) + 1;
  if (end === 0 || end === parts.length) return undefined;
  if (!parts.slice(0, end - 1).every(isAppFolder)) return undefined;
  if (parts.slice(end).some((part) => APP_ICON_FOLDER.test(part))) return undefined;
  return parts.slice(0, end).join("/");
}

/** The screen's top folder, which holds its app target's files in an Xcode project; "" at the top. */
function appFolderOf(screenFile: string): string {
  const [first, ...rest] = screenFile.split("/");
  return rest.length === 0 || first === undefined ? "" : first;
}

/** The folder's files git tracks or would add, so a new image shows before it is committed. */
async function appFiles(repo: string, folder: string): Promise<string[]> {
  const pathspec = folder === "" ? [] : ["--", folder];
  const out = await git(repo, [LITERAL, ...LIST_FILES, ...pathspec]);
  return out.split("\0").filter((rel) => rel !== "");
}

/** The files that are plain files in the working tree, reached through no symlink, so none leads elsewhere. */
async function plainFiles(realRepo: string, files: readonly string[]): Promise<AssetFile[]> {
  const found: AssetFile[] = [];
  for (const rel of files) {
    const location = path.join(realRepo, rel);
    const real = await realpath(location).catch(unreachableAsUndefined);
    if (real !== location) continue;
    const stats = await lstat(location);
    if (stats.isFile()) found.push({ path: rel, location, size: stats.size, modifiedMs: stats.mtimeMs });
  }
  return found;
}

function unreachableAsUndefined(error: unknown): undefined {
  if (error instanceof Error && "code" in error && UNREACHABLE.has(error.code)) return undefined;
  throw error;
}

function reportSkipped(repo: string, catalog: string, maxBytes: number) {
  const key = path.join(repo, catalog);
  if (skippedCatalogs.has(key)) return;
  skippedCatalogs.add(key);
  const limit = maxBytes / BYTES_PER_MB;
  console.warn(`Codual left ${catalog} out of previews: the app's asset catalogs pass ${limit} MB.`);
}
