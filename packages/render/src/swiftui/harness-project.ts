import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeInside } from "../harness-folder.js";
import { PROJECT } from "./xcodebuild.js";

const TEMPLATE = fileURLToPath(new URL("../../harness/swiftui/", import.meta.url));
const TEMPLATE_FILES = [path.join(PROJECT, "project.pbxproj"), "Host/HostApp.swift", "Host/Info.plist"];

export const harnessRoot = (cacheDir: string) => path.join(cacheDir, "harness", "swiftui");

/**
 * Variance's own Xcode project in the cache: a small host app that links a local package holding the
 * variants. The user's app is never built; only the screen's files are copied into the package later.
 * Unchanged template files are left alone, so the next build stays incremental.
 */
export async function prepareHarness(cacheDir: string): Promise<string> {
  const root = harnessRoot(cacheDir);
  await mkdir(root, { recursive: true });
  for (const file of TEMPLATE_FILES) await writeInside(root, file, await readFile(path.join(TEMPLATE, file)));
  return root;
}
