import { rm, stat } from "node:fs/promises";
import path from "node:path";
import { type AppRecordings, createAppRecordings } from "../app-network.js";
import { defaultCacheDir } from "../cache.js";
import type { RenderJob, VariantInput } from "../job.js";
import type { VariantHost } from "../render-loop.js";
import { type RunningApp, renderedUnlessCrashed } from "../rendered-unless-crashed.js";
import type { Renderer } from "../renderer.js";
import { type SignalServer, startSignalServer } from "../signal-server.js";
import * as simulator from "../simulator.js";
import {
  bootDevice,
  captureScreen,
  createSimulatorRenderer,
  DEFAULT_DEVICE,
  type SimulatorHost,
} from "../simulator-host.js";
import type { Teardown } from "../teardown.js";
import { buildEmptyHost, buildJob, type Stubs } from "./build-job.js";
import { prepareHarness } from "./harness-project.js";
import { appPath } from "./xcodebuild.js";

const BUNDLE_ID = "dev.variants.host";
/** What the host app prints, which a crash takes its last lines from; each launch starts it afresh. */
const APP_OUTPUT = "app-output.log";
const DEFAULT_VARIANT_TIMEOUT_MS = 20_000;

export interface SwiftUIRendererOptions {
  /** The simulator device type to warm up, such as "iPhone 16". */
  device?: string;
  /** Where the harness, its build and the simulator list live. */
  cacheDir?: string;
  /** How long one variant may take to report it rendered, once built, before it counts as failed. */
  variantTimeoutMs?: number;
  /** Told once, when another Codual process holds the simulators and this renderer starts waiting for them. */
  onLockWait?: () => void;
}

interface Host extends SimulatorHost {
  root: string;
  signals: SignalServer;
  /** Aborted on stop, which stops a build in progress. */
  builds: AbortSignal;
  stubs: Stubs;
  /** The build running on which simulator, so a new build or device installs and launches again. */
  running: (RunningApp & { build: number }) | undefined;
  /** The recording of the app's requests, from just before its launch until it's launched again or stopped. */
  recordings: AppRecordings;
}

/**
 * Renders SwiftUI screens on Codual's own iOS simulator. The variants of a job compile into Codual's
 * own host app in one incremental build, each as its own module; the warm app then shows each variant in
 * turn and reports when it has been drawn, and only then is the screenshot taken. Jobs render one at a time.
 */
export function createSwiftUIRenderer(options: SwiftUIRendererOptions = {}): Renderer {
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const variantTimeoutMs = options.variantTimeoutMs ?? DEFAULT_VARIANT_TIMEOUT_MS;
  return createSimulatorRenderer<Host>(
    {
      platform: "ios",
      bundleId: BUNDLE_ID,
      start: (deviceType, teardown) => startHost(cacheDir, deviceType, teardown),
      openDevice: (host, deviceType) => bootDevice(cacheDir, deviceType, BUNDLE_ID, host.teardown),
      variantHost: (host, job) => variantHost(host, job, variantTimeoutMs),
    },
    {
      cacheDir,
      device: options.device ?? DEFAULT_DEVICE,
      ...(options.onLockWait !== undefined && { onLockWait: options.onLockWait }),
    },
  );
}

/** Builds the empty host app and opens it, so a job only compiles its own variants. */
async function startHost(cacheDir: string, deviceType: string, teardown: Teardown): Promise<Host> {
  const root = await prepareHarness(cacheDir);
  const signals = await startSignalServer();
  await teardown.add(() => signals.close());
  // The first build and the first boot each take a while, so they run side by side; both finish before a
  // failure is thrown, so stopping never races a boot still in progress.
  const [built, booted] = await Promise.allSettled([
    buildEmptyHost(root, teardown.signal),
    bootDevice(cacheDir, deviceType, BUNDLE_ID, teardown),
  ]);
  if (built.status === "rejected") throw built.reason;
  if (booted.status === "rejected") throw booted.reason;
  const device = { type: deviceType, udid: booted.value };
  const stubs = { types: new Set<string>(), modules: new Set<string>() };
  // Builds stop as soon as the renderer starts stopping, so a stop never waits for one, first build included.
  const host: Host = {
    root,
    signals,
    builds: teardown.signal,
    stubs,
    teardown,
    device,
    running: undefined,
    recordings: createAppRecordings({ codualOrigin: new URL(signals.url).origin, signal: teardown.signal }),
  };
  await teardown.add(() => host.recordings.stop());
  await openApp(host);
  return host;
}

/** Builds the job's variants once, on its first variant, then shows each in the warm app. */
function variantHost(host: Host, job: RenderJob, timeoutMs: number): VariantHost {
  let failures: Promise<Map<string, string>> | undefined;
  return {
    async show(variant: VariantInput, renderId: string) {
      failures ??= buildJob(host.root, job, host.stubs, host.builds);
      const failure = (await failures).get(variant.id);
      if (failure !== undefined) throw new Error(failure);
      const app = await openApp(host);
      const expectation = host.signals.expect(renderId, timeoutMs);
      host.signals.publish({ variant: variant.id, renderId });
      return renderedUnlessCrashed(expectation, app).catch(async (error: unknown) => {
        // The screen may have crashed the app, so the next variant launches it afresh, recording anew.
        host.running = undefined;
        await host.recordings.stop();
        throw error;
      });
    },
    capture: () => captureScreen(host.device.udid, host.root),
  };
}

/** Installs and launches the latest build on the current simulator, unless it is already running there. */
async function openApp(host: Host): Promise<RunningApp> {
  const app = appPath(host.root);
  const build = await buildStamp(app);
  const { udid } = host.device;
  if (host.running?.udid === udid && host.running.build === build) return host.running;
  // A fresh launch must not pick up the last request, which may be the one that crashed the app.
  host.signals.publish(undefined);
  // The launch below ends the app running now, so its recording ends too; each launch records its own requests.
  host.running = undefined;
  await host.recordings.stop();
  await simulator.install(udid, app);
  const output = path.join(host.root, APP_OUTPUT);
  // simctl adds to the file, so a crash would otherwise get lines from an earlier launch.
  await rm(output, { force: true });
  const network = await host.recordings.start();
  const args = ["-VariantsRequestURL", host.signals.requestUrl, "-VariantsSignalURL", host.signals.url];
  const launchedAt = Date.now();
  const pid = await simulator
    .launch(udid, BUNDLE_ID, args, { output, environment: network.environment })
    .catch(async (error: unknown) => {
      await host.recordings.stop();
      throw error;
    });
  host.running = { udid, bundleId: BUNDLE_ID, pid, appPath: app, launchedAt, output, network, build };
  return host.running;
}

/**
 * When the app was last built: a build that changed code relinks the executable, and one that changed only the
 * assets recompiles the catalog, which the host always has.
 */
async function buildStamp(app: string): Promise<number> {
  const stamps = await Promise.all(
    ["VariantsHost", "Assets.car"].map(async (name) => (await stat(path.join(app, name))).mtimeMs),
  );
  return Math.max(...stamps);
}
