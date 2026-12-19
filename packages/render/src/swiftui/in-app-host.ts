import { mkdir } from "node:fs/promises";
import path from "node:path";
import { harnessTemplate } from "../harness-folder.js";
import type { AppSource, RenderJob, VariantInput } from "../job.js";
import type { RenderStep } from "../renderer.js";
import { type AppBuild, appOf, projectFolders } from "./app-build.js";
import { buildDesign, removeDesigns } from "./design-library.js";
import { viewName } from "./screen-entry.js";
import { PROCESSOR, runTool, TookTooLong } from "./xcodebuild.js";

const HOST_SOURCES = ["RenderHost.swift", "InAppHost.swift"];
/** The oldest iOS Codual's host runs on; the app may need a newer one. */
const HOST_TRIPLE = `${PROCESSOR}-apple-ios17.0-simulator`;

/** Where the app's builds, Codual's host and the designs are. */
export const harnessRoot = (cacheDir: string) => path.join(cacheDir, "harness", "swiftui");

/** What draws a design inside the user's app: the app, the host it loads as it launches, and the design. */
export interface InAppDesign {
  app: AppBuild;
  hostLibrary: string;
  library: string;
}

/** Builds a variant to be drawn inside the app it's from. */
export type BuildInApp = (source: AppSource, job: RenderJob, variant: VariantInput) => Promise<InAppDesign>;

/** Builds an app once for each revision of its files. A build is kept on disk too; a failure only until this stops. */
export function inAppBuilder(
  folder: string,
  signal: AbortSignal,
  onStep: (step: RenderStep) => void,
): BuildInApp {
  const builds = new Map<string, Promise<AppBuild | undefined>>();
  let builtRevision: string | undefined;
  let host: Promise<string> | undefined;

  const onBuild = () => onStep("building");
  const buildOf = (projectFolder: string, revision: string) => {
    const build =
      builds.get(projectFolder) ?? appOf(projectFolder, { cacheDir: folder, revision, signal, onBuild });
    builds.set(projectFolder, build);
    return build;
  };

  const appFor = async ({ root, revision }: AppSource, entry: string) => {
    if (revision !== builtRevision) builds.clear();
    builtRevision = revision;
    try {
      // The nearest project may be a library's, inside the app's.
      for (const projectFolder of await projectFolders(root, entry)) {
        const app = await buildOf(projectFolder, revision);
        if (app !== undefined) return app;
      }
    } catch (error) {
      signal.throwIfAborted();
      // The app's files aren't at fault, so the next preview builds again.
      if (error instanceof TookTooLong) {
        builds.clear();
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Codual couldn't build the app: ${reason}`);
    }
    throw new Error("Codual couldn't find the app: no Xcode project above the screen's file makes one.");
  };

  return async (source, job, variant) => {
    onStep("preparing");
    const app = await appFor(source, job.entry);
    // Again, as the app may have been built in between.
    onStep("preparing");
    host ??= prepareHost(folder, signal).catch((error: unknown) => {
      // So the next preview builds it again.
      host = undefined;
      throw error;
    });
    const hostLibrary = await host;
    const design = {
      root: source.root,
      entry: job.entry,
      view: viewName(job.entry, job.component),
      files: { ...job.files, ...variant.files },
    };
    return { app, hostLibrary, library: await buildDesign(app, design, folder, signal) };
  };
}

/** Clears what an earlier host left, and builds this one, as a library the app loads as it launches. */
async function prepareHost(folder: string, signal: AbortSignal): Promise<string> {
  await mkdir(folder, { recursive: true });
  await removeDesigns(folder);
  const library = path.join(folder, "VariantsInAppHost.dylib");
  const compiling = [
    ...["--sdk", "iphonesimulator", "swiftc", "-emit-library", "-parse-as-library"],
    ...["-module-name", "VariantsInAppHost", "-swift-version", "5", "-target", HOST_TRIPLE],
    // Runs `variants_start` as the library loads.
    ...["-Xlinker", "-init", "-Xlinker", "_variants_start", "-o", library, ...HOST_SOURCES],
  ];
  await runTool("xcrun", compiling, harnessTemplate("swiftui"), signal);
  return library;
}
