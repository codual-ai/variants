import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { defaultCacheDir } from "../cache.js";
import { lockHarness } from "../host-lock.js";
import type { RenderJob, RenderResult } from "../job.js";
import { readIfThere } from "../missing-file.js";
import type { Renderer } from "../renderer.js";
import type { Teardown } from "../teardown.js";
import { warmRenderer } from "../warm-renderer.js";
import { createGradle, ensureGradle, findAndroidSdk, type Gradle } from "./gradle.js";
import {
  CLASSES_FILE,
  harnessRoot,
  PNG_FILE,
  prepareHarness,
  SERVER_FOLDER,
  STATUS_FILE,
  type VariantModule,
  variantFolder,
  writeModules,
} from "./harness-project.js";
import { createRenderServer, type RenderServer, readLaunch } from "./render-server.js";
import { mergeResources, type ResourceNeeds } from "./stubs.js";
import { COMPOSE_DEFAULT_DEVICE, DEVICE, entrySources, planVariant } from "./variant-plan.js";

export { COMPOSE_DEFAULT_DEVICE } from "./variant-plan.js";

const DEFAULT_BUILD_TIMEOUT_MS = 300_000;
const DEFAULT_RENDER_TIMEOUT_MS = 60_000;
// The first start downloads Gradle, the Android libraries and Robolectric's Android jar (about 1.5 GB).
const WARM_UP_TIMEOUT_MS = 30 * 60_000;
const KOTLIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KOTLIN_ERROR = /^e: file:\/\/(\S+?):(\d+):(\d+) (.*)$/gm;
const MAX_ERRORS = 10;
const OUTPUT_TAIL_CHARS = 2_000;

export interface ComposeRendererOptions {
  /** Where the harness, its Gradle and its downloads live. */
  cacheDir?: string;
  /** A Gradle executable to use instead of the pinned one Codual downloads. */
  gradle?: string;
  /** How long one job's compile may take. */
  buildTimeoutMs?: number;
  /** How long one variant's render may take in the render JVM. */
  renderTimeoutMs?: number;
  /** Told once, when another Codual process holds the simulators and this renderer starts waiting for them. */
  onLockWait?: () => void;
}

interface Host {
  root: string;
  gradle: Gradle;
  /** The render JVM, once a build has produced it. */
  server: RenderServer | undefined;
  /** Every R class and resource the session has needed; the server is built with all of them. */
  resources: ResourceNeeds;
  /** What the running server was started with, so a change restarts it. */
  serverKey: string;
}

/**
 * Renders Jetpack Compose screens on the JVM, with no emulator. Each variant is compiled as its own module
 * of Codual's Gradle project on one warm Gradle daemon, then rendered by one warm render JVM, whose
 * Android runtime (Robolectric's native graphics) is set up once; each variant's classes load in a fresh
 * class loader, so variants never see each other's code.
 */
export function createComposeRenderer(options: ComposeRendererOptions = {}): Renderer {
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const timeouts = {
    build: options.buildTimeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS,
    render: options.renderTimeoutMs ?? DEFAULT_RENDER_TIMEOUT_MS,
  };
  return warmRenderer<Host>({
    platform: "android",
    start: (teardown) => startHost(cacheDir, options, teardown),
    check(job) {
      if (!job.entry.endsWith(".kt")) throw new Error(`The entry ${job.entry} isn't a Kotlin file.`);
      if (job.component !== "default" && !KOTLIN_NAME.test(job.component)) {
        throw new Error(`${job.component} isn't a Kotlin function name.`);
      }
      if (!DEVICE.test(job.device)) {
        throw new Error(
          `Compose devices are Robolectric qualifiers such as ${COMPOSE_DEFAULT_DEVICE}, not "${job.device}".`,
        );
      }
    },
    render: (host, job) => renderJob(host, job, timeouts),
  });
}

async function startHost(
  cacheDir: string,
  { gradle: gradlePath, onLockWait }: ComposeRendererOptions,
  teardown: Teardown,
): Promise<Host> {
  const sdk = await findAndroidSdk();
  const folder = harnessRoot(cacheDir);
  await mkdir(folder, { recursive: true });
  // Gradle reports files by their real path (temp folders on macOS sit behind /var).
  const root = await realpath(folder);
  await teardown.add(
    await lockHarness(root, {
      signal: teardown.signal,
      ...(onLockWait !== undefined && { onWait: onLockWait }),
    }),
  );
  await prepareHarness(root);
  const gradle = createGradle(gradlePath ?? (await ensureGradle(root, teardown.signal)), root, sdk);
  await teardown.add(() => gradle.stop());
  const host: Host = { root, gradle, server: undefined, resources: new Map(), serverKey: "" };
  await teardown.add(() => host.server?.stop() ?? Promise.resolve());
  // The warm-up compiles and renders for minutes at first; stopping ends it at once, so a stop never waits for it.
  const endWarmUp = () => void Promise.all([gradle.stop(), host.server?.stop()]).catch(() => undefined);
  teardown.signal.addEventListener("abort", endWarmUp, { once: true });
  // Compiles and renders a blank screen, so the daemon, the downloads and the render JVM's Android runtime
  // are all ready before the first job.
  const blank = {
    index: 0,
    renderId: `warm-up-${randomUUID()}`,
    sources: entrySources(""),
    qualifiers: COMPOSE_DEFAULT_DEVICE,
  };
  let result: Awaited<ReturnType<typeof renderModule>>;
  try {
    const output = await compile(host, [blank], new Map(), WARM_UP_TIMEOUT_MS);
    result = await renderModule(host, blank, output, WARM_UP_TIMEOUT_MS);
  } finally {
    teardown.signal.removeEventListener("abort", endWarmUp);
  }
  if ("error" in result) throw new Error(`The Compose harness didn't start: ${result.error}`);
  return host;
}

async function* renderJob(
  host: Host,
  job: RenderJob,
  timeouts: { build: number; render: number },
): AsyncGenerator<RenderResult> {
  const planned = job.variants.map((variant, index) => planVariant(job, variant, index));
  const ready = planned.flatMap((plan) => ("module" in plan ? [plan] : []));
  const resources = mergeResources([host.resources, ...ready.map((plan) => plan.resources)]);
  const output =
    ready.length === 0
      ? ""
      : await compile(
          host,
          ready.map((plan) => plan.module),
          resources,
          timeouts.build,
        );
  for (const plan of planned) {
    if ("error" in plan) {
      yield { variantId: plan.variant.id, error: plan.error };
      continue;
    }
    const result = await renderModule(host, plan.module, output, timeouts.render);
    yield { variantId: plan.variant.id, ...result };
  }
}

/**
 * Writes the modules and compiles them and the server in one build. When the server's classpath or the
 * resources it carries changed, the render JVM is restarted with the new ones; its Android runtime has the
 * R classes loaded, so it can't take new ones in place.
 */
async function compile(host: Host, modules: VariantModule[], resources: ResourceNeeds, timeoutMs: number) {
  await rm(path.join(host.root, SERVER_FOLDER, "server.txt"), { force: true });
  await writeModules(host.root, modules, resources);
  const tasks = [
    ...modules.map((module) => `:${variantFolder(module.index)}:variantsClasses`),
    `:${SERVER_FOLDER}:variantsServer`,
  ];
  const output = await host.gradle.run(["--continue", "--quiet", ...tasks], timeoutMs);
  const launch = await readIfThere(path.join(host.root, SERVER_FOLDER, "server.txt"));
  const serverKey = `${launch}\n${JSON.stringify([...resources].map(([name, kinds]) => [name, [...kinds].map(([kind, names]) => [kind, [...names].sort()])]))}`;
  if (launch !== "" && serverKey !== host.serverKey) {
    await host.server?.stop();
    host.server = createRenderServer(await readLaunch(host.root, SERVER_FOLDER));
    host.serverKey = serverKey;
    host.resources = resources;
  }
  return output;
}

type Built = { png: Uint8Array; durationMs: number; elements: readonly [] } | { error: string };

/**
 * Renders one compiled variant in the render JVM. It rendered only if the server wrote this render's id
 * with "rendered", after the PNG. Otherwise the error is its compile errors, the exception the render threw,
 * or the end of Gradle's output.
 */
async function renderModule(
  host: Host,
  module: VariantModule,
  output: string,
  timeoutMs: number,
): Promise<Built> {
  const folder = path.join(host.root, variantFolder(module.index));
  const compileErrors = kotlinErrors(output, path.join(folder, "src"));
  if (compileErrors.length > 0) return { error: compileErrors.join("\n") };
  const { server } = host;
  if ((await readIfThere(path.join(folder, CLASSES_FILE))) === "" || server === undefined) {
    return { error: `The build failed: ${output.trim().slice(-OUTPUT_TAIL_CHARS)}` };
  }
  // Timed like React Native's: from asking for this variant's render to having its image.
  const started = Date.now();
  try {
    await server.render(module.renderId, folder, module.qualifiers, timeoutMs);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  const [renderId, state, ...detail] = (await readIfThere(path.join(folder, STATUS_FILE))).split("\n");
  if (renderId !== module.renderId) return { error: "The render JVM didn't report this render." };
  if (state !== "rendered") return { error: detail.join("\n").trim() };
  const png = await readFile(path.join(folder, PNG_FILE));
  return { png: new Uint8Array(png), durationMs: Date.now() - started, elements: [] };
}

/** Kotlin's errors for files under `sources`, named by their path in the job. */
function kotlinErrors(output: string, sources: string): string[] {
  const errors: string[] = [];
  for (const [, file = "", line, column, message] of output.matchAll(KOTLIN_ERROR)) {
    const rel = path.relative(sources, decodeURIComponent(file)).split(path.sep).join("/");
    if (rel.startsWith("..") || errors.length >= MAX_ERRORS) continue;
    const where = rel.startsWith("main/kotlin/screen/") ? rel.slice("main/kotlin/screen/".length) : rel;
    errors.push(
      where.startsWith("main/kotlin/variants/")
        ? `Calling the composable: ${message}`
        : `${where}:${line}:${column} ${message}`,
    );
  }
  return errors;
}
