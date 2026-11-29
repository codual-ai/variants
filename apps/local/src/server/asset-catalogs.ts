import { readFile, stat } from "node:fs/promises";
import path from "node:path";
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

const skippedCatalogs = new Set<string>();

/**
 * The files of the app's asset catalogs, path to bytes, read from the working tree for a SwiftUI screen's
 * preview. Catalogs whose total would pass `maxBytes` are left out, with a message saying so.
 */
export async function assetCatalogFiles(
  repo: string,
  screenFile: string,
  maxBytes = MAX_ASSET_BYTES,
): Promise<Record<string, Uint8Array>> {
  const assets: Record<string, Uint8Array> = {};
  let total = 0;
  for (const [catalog, files] of appCatalogs(await appFiles(repo, appFolderOf(screenFile)))) {
    const sizes = await existingFileSizes(repo, files);
    const bytes = [...sizes.values()].reduce((sum, size) => sum + size, 0);
    if (total + bytes > maxBytes) {
      reportSkipped(repo, catalog, maxBytes);
      continue;
    }
    total += bytes;
    for (const rel of sizes.keys()) assets[rel] = await readFile(path.join(repo, rel));
  }
  return assets;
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

/** The catalog folder a file is in, unless it is outside the app's own folders or in an app icon set. */
function catalogOf(rel: string): string | undefined {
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

async function existingFileSizes(repo: string, files: readonly string[]): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  for (const rel of files) {
    try {
      sizes.set(rel, (await stat(path.join(repo, rel))).size);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
  }
  return sizes;
}

function reportSkipped(repo: string, catalog: string, maxBytes: number) {
  const key = path.join(repo, catalog);
  if (skippedCatalogs.has(key)) return;
  skippedCatalogs.add(key);
  const limit = maxBytes / BYTES_PER_MB;
  console.warn(`Codual left ${catalog} out of previews: the app's asset catalogs pass ${limit} MB.`);
}
