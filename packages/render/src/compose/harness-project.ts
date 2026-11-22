import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncFolder, writeInside } from "../harness-folder.js";
import { type ResourceNeeds, resourceFiles } from "./stubs.js";

const TEMPLATE = fileURLToPath(new URL("../../harness/compose/", import.meta.url));
const ROOT_FILES = ["settings.gradle.kts", "build.gradle.kts", "gradle.properties"];
const ROBOLECTRIC_SDK = 35;
export const SERVER_FOLDER = "server";
// What a variant's folder holds after a build and a render: its class folders, its outcome and its image.
export const CLASSES_FILE = "classes.txt";
export const STATUS_FILE = "status.txt";
export const PNG_FILE = "render.png";

export const harnessRoot = (cacheDir: string) => path.join(cacheDir, "harness", "compose");
export const variantFolder = (index: number) => `variant${index}`;

/** One variant's Gradle module: its sources (relative to `src/`) and the render it reports. */
export interface VariantModule {
  index: number;
  renderId: string;
  sources: Map<string, string>;
  /** Robolectric's device qualifiers, such as `w411dp-h891dp-night-420dpi`. */
  qualifiers: string;
}

const template = (file: string) => readFile(path.join(TEMPLATE, file), "utf8");

/** Copies the harness's Gradle settings and the render server in; files already up to date are left alone. */
export async function prepareHarness(root: string): Promise<void> {
  for (const file of ROOT_FILES) await writeInside(root, file, await template(file));
  await writeInside(root, path.join(SERVER_FOLDER, "build.gradle.kts"), await template("server.gradle.kts"));
  const sources = new Map([
    ["test/kotlin/RenderServer.kt", await template("RenderServer.kt")],
    ["test/kotlin/RenderTest.kt", await template("RenderTest.kt")],
    ["test/resources/robolectric.properties", `sdk=${ROBOLECTRIC_SDK}\n`],
  ]);
  await syncFolder(path.join(root, SERVER_FOLDER, "src"), sources);
}

/**
 * Writes one Gradle module per variant (in a fixed folder per position, so the next job's compile is
 * incremental) and one per R class with its placeholder resources, then lists them, with the server, for
 * the settings. Clears each variant's earlier classes list, status and PNG, so nothing left by a previous
 * build or render can count for this one.
 */
export async function writeModules(
  root: string,
  variants: readonly VariantModule[],
  resources: ResourceNeeds,
) {
  const variantBuild = await template("variant.gradle.kts");
  const resourcesBuild = await template("resources.gradle.kts");
  const modules: string[] = [];
  for (const variant of variants) {
    const folder = variantFolder(variant.index);
    await syncFolder(path.join(root, folder, "src"), variant.sources);
    await writeInside(root, path.join(folder, "build.gradle.kts"), variantBuild);
    for (const output of [CLASSES_FILE, STATUS_FILE, PNG_FILE]) {
      await rm(path.join(root, folder, output), { force: true });
    }
    modules.push(folder);
  }
  const packages = [...resources.keys()].sort();
  for (const [index, packageName] of packages.entries()) {
    const folder = `resources${index}`;
    const files = resourceFiles(resources.get(packageName) ?? new Map());
    const res = new Map([...files].map(([rel, text]) => [`main/res/${rel}`, text]));
    await syncFolder(path.join(root, folder, "src"), res);
    await writeInside(root, path.join(folder, "build.gradle.kts"), resourcesBuild);
    await writeInside(root, path.join(folder, "namespace.txt"), `${packageName}\n`);
    modules.push(folder);
  }
  await writeInside(root, "modules.txt", `${[...modules, SERVER_FOLDER].join("\n")}\n`);
}
