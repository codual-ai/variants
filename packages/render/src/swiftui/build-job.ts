import path from "node:path";
import { syncFolder } from "../harness-folder.js";
import type { RenderJob } from "../job.js";
import { HOST_CATALOG, hostCatalogFiles } from "./asset-catalog.js";
import {
  GENERATED_FILES,
  isSwiftIdentifier,
  type ModulePlan,
  PACKAGE_FOLDER,
  packageFiles,
  viewName,
} from "./generated.js";
import { previewOf } from "./swift-preview.js";
import { errorMessage, parseBuildErrors, xcodebuild } from "./xcodebuild.js";

const SWIFT_FILE = /\.swift$/;
// A missing type, or a missing name that reads as a type (`StreakBadge()`), and a missing module.
const MISSING_TYPE = /^cannot find (?:type )?'([A-Z][A-Za-z0-9_]*)' in scope$/;
const MISSING_MODULE = /^no such module '([A-Za-z_][A-Za-z0-9_]*)'$/;
// The harness's own call to the view, when the view needs arguments and its file has no preview.
const MISSING_ARGUMENTS = /^VariantsEntry\.swift:\d+:\d+: missing arguments? for parameters? /;
const DECLARATION = /\b(?:struct|class|enum|protocol|actor|typealias)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
// Each round either learns a stub or drops a failing variant; this caps the slow case.
const MAX_ROUNDS = 6;

/** Types and modules the host has had to stub; kept across jobs, so a later job skips the extra build. */
export interface Stubs {
  types: Set<string>;
  modules: Set<string>;
}

/**
 * Builds every variant of the job, and the job's asset catalogs, into the host app in one incremental build, and returns the variants that
 * didn't compile, by id, with their errors. A type or module the job doesn't carry is stubbed and the build
 * runs again; a variant that still fails is left out, so the others still render.
 */
export async function buildJob(
  root: string,
  job: RenderJob,
  stubs: Stubs,
  signal: AbortSignal,
): Promise<Map<string, string>> {
  const view = viewName(job.entry, job.component);
  refuseGeneratedNames(job);
  const failures = new Map<string, string>();
  // Types the compiler reported missing in each variant; stubbed there even if it seems to declare them.
  const missing = new Map(job.variants.map((variant) => [variant.id, new Set<string>()]));
  await syncFolder(path.join(root, HOST_CATALOG), hostCatalogFiles(job.assets));
  for (let round = 1; ; round += 1) {
    const modules = job.variants
      .filter((variant) => !failures.has(variant.id))
      .map((variant) =>
        modulePlan(
          variant.id,
          job.entry,
          { ...job.files, ...variant.files },
          stubs.types,
          missing.get(variant.id),
        ),
      );
    if (modules.length === 0) return failures;
    await syncFolder(path.join(root, PACKAGE_FOLDER), packageFiles(modules, stubs.modules, view));
    const outcome = await xcodebuild(root, signal);
    if (outcome.ok) return failures;
    const errors = parseBuildErrors(outcome.output);
    if (errors.byModule.size === 0) throw harnessError(errors.other, outcome.output);
    let learned = false;
    for (const [index, lines] of errors.byModule) {
      const own = missing.get(modules[index]?.id ?? "");
      for (const line of lines) learned = (own !== undefined && learnStub(line, view, stubs, own)) || learned;
    }
    if (learned && round < MAX_ROUNDS) continue;
    for (const [index, lines] of errors.byModule) {
      const module = modules[index];
      if (module !== undefined)
        failures.set(module.id, errorMessage(lines.map((line) => explain(line, view, module))));
    }
  }
}

/** Builds the host app with no variants, so it is warm and a job only compiles its own modules. */
export async function buildEmptyHost(root: string, signal: AbortSignal): Promise<void> {
  await syncFolder(path.join(root, HOST_CATALOG), hostCatalogFiles({}));
  await syncFolder(path.join(root, PACKAGE_FOLDER), packageFiles([], new Set(), ""));
  const outcome = await xcodebuild(root, signal);
  if (!outcome.ok) throw harnessError(parseBuildErrors(outcome.output).other, outcome.output);
}

/** A build that broke outside the variants: the harness itself, or Xcode. */
function harnessError(errors: readonly string[], output: string): Error {
  const detail = errors.length > 0 ? errorMessage(errors) : output.trim().slice(-2_000);
  return new Error(`The SwiftUI harness didn't build: ${detail}`);
}

/**
 * Adds the stub an error asks for; true if this job didn't have it yet. The view being rendered is never
 * stubbed, so a misnamed component stays a compile error instead of rendering a placeholder.
 */
function learnStub(line: string, view: string, stubs: Stubs, missing: Set<string>): boolean {
  const message = line.replace(/^.*?:\d+:\d+: /, "");
  const type = MISSING_TYPE.exec(message)?.[1];
  if (type !== undefined && type !== view && !missing.has(type)) {
    missing.add(type);
    stubs.types.add(type);
    return true;
  }
  const module = MISSING_MODULE.exec(message)?.[1];
  if (module !== undefined && isSwiftIdentifier(module) && !stubs.modules.has(module)) {
    stubs.modules.add(module);
    return true;
  }
  return false;
}

/** A compile error, or for the harness's own call to a view that needs arguments, what to do about it. */
function explain(line: string, view: string, module: ModulePlan): string {
  if (!MISSING_ARGUMENTS.test(line)) return line;
  const preview = previewOf(module.files.get(module.entry) ?? "", view);
  return preview !== undefined && "unusable" in preview
    ? `Codual couldn't use ${view}'s #Preview; ${preview.unusable}.`
    : `Codual couldn't build ${view} without arguments; add a #Preview to its file so Codual knows how to show it.`;
}

/**
 * One variant's module: its Swift files (nothing else compiles), and a stub for every stubbed type it
 * doesn't declare itself, since a type one job lacked may be among the next job's files.
 */
function modulePlan(
  id: string,
  entry: string,
  files: Readonly<Record<string, string>>,
  types: ReadonlySet<string>,
  missing: ReadonlySet<string> = new Set(),
): ModulePlan {
  const swift = new Map(Object.entries(files).filter(([rel]) => SWIFT_FILE.test(rel)));
  const declared = new Set(
    [...swift.values()].flatMap((text) => [...text.matchAll(DECLARATION)].map((m) => m[1])),
  );
  const carried = [...types].filter((name) => !declared.has(name));
  return { id, entry, files: swift, stubTypes: new Set([...carried, ...missing]) };
}

/** A job can't carry a file where the harness writes its own, or one would silently replace the other. */
function refuseGeneratedNames(job: RenderJob) {
  const paths = [job.files, ...job.variants.map((variant) => variant.files)].flatMap(Object.keys);
  // Swift doesn't allow two files with one name in a module, whatever their folders.
  const clash = paths.find((rel) => GENERATED_FILES.has(path.posix.basename(rel).toLowerCase()));
  if (clash !== undefined) throw new Error(`${clash} is a name the SwiftUI harness uses; rename that file.`);
}
