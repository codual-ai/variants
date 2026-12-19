import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { findApp } from "@codual/runner";
import { z } from "zod";
import { isMissingFile } from "../missing-file.js";
import { compileArgumentsOf } from "./compile-arguments.js";
import { saveBuild, savedBuild } from "./saved-build.js";
import { buildFailure, PROCESSOR, runTool, SIMULATOR_BUILD, xcodebuild } from "./xcodebuild.js";

const XCODE_PROJECT = /\.(?:xcodeproj|xcworkspace)$/;
const FOLDER_DIGEST_CHARS = 12;
const FILE_LIST = /\.SwiftFileList$/;
const ESCAPED = /\\(.)/g;
/** What the last build made, and from what, beside it. */
const BUILD_NOTE = "codual-build.json";
/** Bumped whenever Codual builds apps, or notes what it built, differently. */
const BUILD_VERSION = 1;

/** The user's app, built for the simulator so that a design's code can use everything in it. */
export interface AppBuild {
  appPath: string;
  bundleId: string;
  /** The app's own module. */
  moduleName: string;
  /** When it was built, which tells one build from the next. */
  builtAt: number;
  /** The Swift compiler's arguments that let a file use the app's modules. */
  compileArguments: readonly string[];
  /** The module each of the app's Swift files is compiled in, by its absolute path. */
  moduleOf: ReadonlyMap<string, string>;
}

/** The folders above `file` with an Xcode project in them, nearest first, no higher than `root`. */
export async function projectFolders(root: string, file: string): Promise<string[]> {
  const found: string[] = [];
  for (let rel = path.dirname(file); ; rel = path.dirname(rel)) {
    const folder = path.join(root, rel);
    if ((await entriesOf(folder)).some((name) => XCODE_PROJECT.test(name))) found.push(folder);
    if (rel === ".") return found;
  }
}

/** The names in the folder; none when it isn't there, as for a screen that has moved since. */
const entriesOf = (folder: string) =>
  readdir(folder).catch((error: unknown): string[] => {
    if (isMissingFile(error)) return [];
    throw error;
  });

/** Where a project's app is built, and the revision of the files it's built from. */
export interface AppBuildOptions {
  cacheDir: string;
  revision: string;
  signal: AbortSignal;
  /** Told before the app is built, as it isn't when the last build still holds. */
  onBuild: () => void;
}

/**
 * The app of the Xcode project in `folder`, built unless the last build was made the same way from the same revision;
 * undefined when the project makes no app, such as a library's. It goes in `cacheDir`, so the next build is incremental
 * and the user's own builds are left alone.
 */
export async function appOf(
  folder: string,
  { cacheDir, revision, signal, onBuild }: AppBuildOptions,
): Promise<AppBuild | undefined> {
  const derivedData = path.join(cacheDir, "apps", `${path.basename(folder)}-${digestOf(folder)}`);
  const note = path.join(derivedData, BUILD_NOTE);
  const xcode = await runTool("xcodebuild", ["-version"], folder, signal);
  const madeFrom = JSON.stringify([BUILD_VERSION, PROCESSOR, xcode, revision]);
  const saved = await savedBuild(note, madeFrom);
  if (saved !== undefined) return saved.app;
  // A build that fails or is stopped leaves files of its own, so the last note no longer holds.
  await rm(note, { force: true });
  onBuild();
  const app = await buildApp(folder, derivedData, signal);
  await mkdir(derivedData, { recursive: true });
  await saveBuild(note, madeFrom, { app });
  return app;
}

async function buildApp(
  folder: string,
  derivedData: string,
  signal: AbortSignal,
): Promise<AppBuild | undefined> {
  const { container, scheme } = await findApp(folder, signal);
  const buildArguments = [
    ...[`-${container.kind}`, container.path, "-scheme", scheme, "-derivedDataPath", derivedData],
    ...SIMULATOR_BUILD,
    // Lets a design use what the app keeps internal, whatever the app's own Debug settings.
    "ENABLE_TESTABILITY=YES",
  ];
  const app = await appMadeBy(folder, buildArguments, signal);
  if (app === undefined) return undefined;
  const outcome = await xcodebuild(folder, buildArguments, signal);
  if (!outcome.ok) throw new Error(buildFailure(outcome.output).replaceAll(`${folder}${path.sep}`, ""));
  const [compileArguments, moduleOf] = await Promise.all([
    compileArgumentsOf(app, folder, buildArguments, signal),
    modulesIn(path.join(derivedData, "Build", "Intermediates.noindex"), app.moduleName),
  ]);
  return { ...app, builtAt: Date.now(), compileArguments, moduleOf };
}

const digestOf = (folder: string) =>
  createHash("sha256").update(folder).digest("hex").slice(0, FOLDER_DIGEST_CHARS);

const settingsSchema = z.array(
  z.object({
    buildSettings: z.object({
      WRAPPER_EXTENSION: z.string().optional(),
      SDKROOT: z.string(),
      TARGET_BUILD_DIR: z.string(),
      FULL_PRODUCT_NAME: z.string(),
      PRODUCT_BUNDLE_IDENTIFIER: z.string().default(""),
      PRODUCT_MODULE_NAME: z.string().default(""),
    }),
  }),
);

/** What the build makes, before it has run. */
export interface AppTarget {
  appPath: string;
  bundleId: string;
  moduleName: string;
  simulatorSdk: string;
}

/** The app a build with `buildArguments` makes, from its settings; undefined when it makes none. */
async function appMadeBy(
  folder: string,
  buildArguments: readonly string[],
  signal: AbortSignal,
): Promise<AppTarget | undefined> {
  const showing = ["-showBuildSettings", "-json", ...buildArguments];
  const settings = settingsSchema.parse(JSON.parse(await runTool("xcodebuild", showing, folder, signal)));
  const app = settings.find(({ buildSettings }) => buildSettings.WRAPPER_EXTENSION === "app")?.buildSettings;
  return (
    app && {
      appPath: path.join(app.TARGET_BUILD_DIR, app.FULL_PRODUCT_NAME),
      bundleId: app.PRODUCT_BUNDLE_IDENTIFIER,
      moduleName: app.PRODUCT_MODULE_NAME,
      simulatorSdk: app.SDKROOT,
    }
  );
}

/**
 * Which module each Swift file is compiled in, from the lists of files Xcode leaves in its build folder; the app's own
 * for a file it shares with another target, such as a widget.
 */
async function modulesIn(intermediates: string, appModule: string): Promise<Map<string, string>> {
  const lists = (await readdir(intermediates, { recursive: true })).filter((rel) => FILE_LIST.test(rel));
  const modules = await Promise.all(
    lists.map(async (rel) => {
      const files = (await readFile(path.join(intermediates, rel), "utf8")).split("\n").filter(Boolean);
      return { name: path.basename(rel).replace(FILE_LIST, ""), files };
    }),
  );
  // A map keeps the last of two entries, so the app's own come last.
  modules.sort((left, right) => Number(left.name === appModule) - Number(right.name === appModule));
  return new Map(
    modules.flatMap(({ name, files }) =>
      files.map((file): [string, string] => [file.replace(ESCAPED, "$1"), name]),
    ),
  );
}
