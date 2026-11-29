import path from "node:path";
import type { HarnessFiles } from "../harness-folder.js";

/** The host app's own asset catalog, compiled into its main bundle, where `Image("name")` and `Color("name")` look. */
export const HOST_CATALOG = "Host/Assets.xcassets";
const CATALOG_FOLDER = /\.xcassets$/;
const CONTENTS = "Contents.json";
const GROUP_CONTENTS = `${JSON.stringify({ info: { author: "xcode", version: 1 } }, null, 2)}\n`;

/**
 * The host catalog's files, path to contents: each of the app's catalogs becomes a group of its own, so its
 * assets keep their names and two catalogs never write over each other's files.
 */
export function hostCatalogFiles(assets: Readonly<Record<string, Uint8Array>>): HarnessFiles {
  const files = new Map<string, string | Uint8Array>([[CONTENTS, GROUP_CONTENTS]]);
  const groups = new Map<string, string>();
  const sorted = Object.entries(assets).sort(([left], [right]) => left.localeCompare(right));
  for (const [rel, bytes] of sorted) {
    const { catalog, inside } = splitAtCatalog(rel);
    let group = groups.get(catalog);
    if (group === undefined) {
      group = `Catalog${groups.size}`;
      groups.set(catalog, group);
      files.set(path.posix.join(group, CONTENTS), GROUP_CONTENTS);
    }
    files.set(path.posix.join(group, inside), bytes);
  }
  return files;
}

/** A path inside a catalog as the catalog's folder and the path within it; the job's schema checks it has both. */
function splitAtCatalog(rel: string): { catalog: string; inside: string } {
  const parts = rel.split("/");
  const end = parts.findIndex((part) => CATALOG_FOLDER.test(part)) + 1;
  return { catalog: parts.slice(0, end).join("/"), inside: parts.slice(end).join("/") };
}
