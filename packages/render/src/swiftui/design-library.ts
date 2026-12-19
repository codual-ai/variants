import { createHash } from "node:crypto";
import { readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { syncFolder } from "../harness-folder.js";
import { isMissingFile } from "../missing-file.js";
import type { AppBuild } from "./app-build.js";
import { withoutBridgingHeader } from "./compile-arguments.js";
import { ENTRY_FILE, explainCompileError, hostedEntry, screenMaker } from "./screen-entry.js";
import { namesIn } from "./swift-declarations.js";
import { codeOnly } from "./swift-preview.js";
import { codeUsedBy, wordsIn } from "./swift-uses.js";
import { DIAGNOSTIC, errorMessage, printedBy, runTool, TookTooLong } from "./xcodebuild.js";

const SWIFT_FILE = /\.swift$/;
const DIGEST_CHARS = 16;

/** One design of a screen: its Swift files, by path from `root`, and the view in `entry` that is the screen. */
export interface Design {
  root: string;
  entry: string;
  view: string;
  files: Readonly<Record<string, string>>;
}

type Files = Map<string, string>;

const designsFolder = (cacheDir: string) => path.join(cacheDir, "designs");

/** Removes the designs built for earlier builds of the app, which nothing loads again. */
export const removeDesigns = (cacheDir: string) =>
  rm(designsFolder(cacheDir), { recursive: true, force: true });

/**
 * Builds the design as a library the running app loads, and gives its path. Only the files the app can't stand
 * in for are compiled; everything else is the app's own code.
 */
export async function buildDesign(
  app: AppBuild,
  design: Design,
  cacheDir: string,
  signal: AbortSignal,
): Promise<string> {
  const { sources, modules } = await sourcesOf(app, design);
  // The app keeps every library it loaded, so each design's module has a name of its own, and one already built is
  // never written over.
  const module = `VariantsDesign_${digestOf(sources, app)}`;
  const folder = path.join(designsFolder(cacheDir), module);
  const library = path.join(folder, `${module}.dylib`);
  if (await isFile(library)) return library;
  await syncFolder(folder, sources);
  const compiling = [
    ...["swiftc", "-emit-library", "-parse-as-library", "-module-name", module, "-o", library],
    ...["-module-cache-path", path.join(cacheDir, "modules"), ...argumentsFor(modules, app)],
    // What the design uses of the app is found in the app as it loads.
    ...["-Xlinker", "-undefined", "-Xlinker", "dynamic_lookup", ...sources.keys()],
  ];
  await runTool("xcrun", compiling, folder, signal).catch((error: unknown) => {
    signal.throwIfAborted();
    if (error instanceof TookTooLong) throw error;
    throw new Error(compileFailure(printedBy(error), design));
  });
  return library;
}

/** The files to compile, by name: the design's own, and the one that makes its screen. And the modules they're from. */
async function sourcesOf(
  app: AppBuild,
  design: Design,
): Promise<{ sources: Files; modules: ReadonlySet<string> }> {
  const files = await ownFiles(app, design);
  const hosted = hostedEntry(design.files[design.entry] ?? "", design.view);
  files.set(design.entry, hosted.source);
  const moduleOf = (rel: string) => app.moduleOf.get(path.join(design.root, rel));
  // A new file belongs where the screen does.
  const screenModule = moduleOf(design.entry) ?? app.moduleName;
  const modules = new Set([...files.keys()].map((rel) => moduleOf(rel) ?? screenModule));
  const imports = [...modules].map((name) => `@testable import ${name}`).join("; ");
  const sources: Files = new Map(
    [...files].map(([rel, text], index) => [
      // Swift can't compile two files with one name; its errors still name the design's own paths.
      `${index}.swift`,
      `${imports}\n#sourceLocation(file: ${JSON.stringify(rel)}, line: 1)\n${text}`,
    ]),
  );
  return { sources: sources.set(ENTRY_FILE, screenMaker(hosted.view)), modules };
}

/** The compiler's arguments for files of `modules`. Only the app's own module sees what its bridging header names. */
const argumentsFor = (modules: ReadonlySet<string>, { compileArguments, moduleName }: AppBuild) =>
  modules.has(moduleName) ? compileArguments : withoutBridgingHeader(compileArguments);

/**
 * The design's files the app can't stand in for: the screen's, the changed ones, and each file they use something from
 * that depends on those, which would go on using the app's. A file where only something else depends on them, such as
 * the page the screen opens from, is left out: its copy would clash with the app's.
 */
async function ownFiles(app: AppBuild, { root, entry, files }: Design): Promise<Files> {
  const own: Files = new Map();
  const fromApp: Files = new Map();
  for (const [rel, text] of Object.entries(files)) {
    if (!SWIFT_FILE.test(rel)) continue;
    const isInApp = rel !== entry && (await isInBuild(app, path.join(root, rel), text));
    (isInApp ? fromApp : own).set(rel, text);
  }
  // Each file added is compiled whole, so what it uses counts too.
  for (let added = own; added.size > 0; ) {
    const ownCode = [...own.values()].map(codeOnly);
    const ownNames = new Set(ownCode.flatMap(namesIn));
    const used = codeUsedBy(ownCode, new Map([...fromApp].map(([rel, text]) => [rel, codeOnly(text)])));
    const dependsOnOwn = (rel: string) => wordsIn(used.get(rel) ?? "").some((word) => ownNames.has(word));
    added = new Map([...fromApp].filter(([rel]) => dependsOnOwn(rel)));
    for (const [rel, text] of added) {
      own.set(rel, text);
      fromApp.delete(rel);
    }
  }
  return own;
}

/** Whether the app was built with `text` as this file. */
const isInBuild = async (app: AppBuild, file: string, text: string) =>
  app.moduleOf.has(file) && (await isFile(file)) && (await readFile(file, "utf8")) === text;

const isFile = (file: string) =>
  stat(file).then(
    (found) => found.isFile(),
    (error: unknown) => {
      if (isMissingFile(error)) return false;
      throw error;
    },
  );

const digestOf = (sources: Files, { appPath, builtAt }: AppBuild) =>
  createHash("sha256")
    .update(JSON.stringify([appPath, builtAt, ...sources]))
    .digest("hex")
    .slice(0, DIGEST_CHARS);

/** The compiler's errors, each once, at the design's own file and line; or else all it printed. */
function compileFailure(output: string, { entry, files, view }: Design): string {
  const lines = new Set(output.split("\n"));
  const errors = [...lines].flatMap((line) => {
    const [, file, row, column, message] = DIAGNOSTIC.exec(line) ?? [];
    return message === undefined
      ? []
      : [explainCompileError(`${file}:${row}:${column}: ${message}`, view, files[entry] ?? "")];
  });
  return errorMessage(errors.length > 0 ? errors : [...lines]);
}
