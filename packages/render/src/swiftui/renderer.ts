import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { crashedAtLaunch } from "../app-crash.js";
import { type AppRecordings, createAppRecordings } from "../app-network.js";
import { defaultCacheDir } from "../cache.js";
import type { RenderJob, VariantInput } from "../job.js";
import { isRunning } from "../process-exit.js";
import type { VariantHost } from "../render-loop.js";
import { type RunningApp, renderedUnlessCrashed } from "../rendered-unless-crashed.js";
import type { Renderer, RenderStep } from "../renderer.js";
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
import { type BuildInApp, harnessRoot, type InAppDesign, inAppBuilder } from "./in-app-host.js";
import { installBuild } from "./installed-build.js";

/** What the running app prints, which a crash takes its last lines from; each launch starts it afresh. */
const APP_OUTPUT = "app-output.log";
const DEFAULT_VARIANT_TIMEOUT_MS = 20_000;
/** How long the app may take, once launched, until it has a screen. */
const STARTUP_TIMEOUT_MS = 60_000;

export interface SwiftUIRendererOptions {
  /** The simulator device type to warm up, such as "iPhone 16". */
  device?: string;
  /** Where the app's builds, the designs and the simulator list live. */
  cacheDir?: string;
  /** How long one variant may take to report it rendered, once built, before it counts as failed. */
  variantTimeoutMs?: number;
  /** Told once, when another Codual process holds the simulators and this renderer starts waiting for them. */
  onLockWait?: () => void;
  /** Told as each step of drawing a variant starts. */
  onStep?: (step: RenderStep) => void;
}

interface Host extends SimulatorHost {
  root: string;
  signals: SignalServer;
  buildInApp: BuildInApp;
  onStep: (step: RenderStep) => void;
  /** The build running on which simulator, so a new build or device installs and launches again. */
  running: (RunningApp & { build: number }) | undefined;
  /** The recording of the app's requests, from just before its launch until it's launched again or stopped. */
  recordings: AppRecordings;
}

/**
 * Renders SwiftUI screens inside the user's app, on Codual's own iOS simulator. The app is built once for each revision
 * of its files, and each variant is a small library the running app loads. The app reports when the variant has been
 * drawn, and only then is the screenshot taken. Jobs render one at a time.
 */
export function createSwiftUIRenderer(options: SwiftUIRendererOptions = {}): Renderer {
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const { onStep = () => {} } = options;
  const variantTimeoutMs = options.variantTimeoutMs ?? DEFAULT_VARIANT_TIMEOUT_MS;
  return createSimulatorRenderer<Host>(
    {
      platform: "ios",
      start: (deviceType, teardown) => startHost({ cacheDir, deviceType, teardown, onStep }),
      openDevice: (host, deviceType) => bootDevice(cacheDir, deviceType, host.teardown),
      variantHost: (host, job) => variantHost(host, job, variantTimeoutMs),
    },
    {
      cacheDir,
      device: options.device ?? DEFAULT_DEVICE,
      ...(options.onLockWait !== undefined && { onLockWait: options.onLockWait }),
    },
  );
}

interface HostOptions {
  cacheDir: string;
  deviceType: string;
  teardown: Teardown;
  onStep: (step: RenderStep) => void;
}

/** Boots Codual's simulator; the app is built and opened with the first variant, whose job names it. */
async function startHost({ cacheDir, deviceType, teardown, onStep }: HostOptions): Promise<Host> {
  onStep("starting");
  const root = harnessRoot(cacheDir);
  await mkdir(root, { recursive: true });
  const signals = await startSignalServer();
  await teardown.add(() => signals.close());
  const recordings = createAppRecordings({
    codualOrigin: new URL(signals.url).origin,
    signal: teardown.signal,
  });
  const udid = await bootDevice(cacheDir, deviceType, teardown);
  await teardown.add(() => recordings.stop());
  return {
    root,
    signals,
    // Builds stop as soon as the renderer starts stopping, so a stop never waits for one.
    buildInApp: inAppBuilder(root, teardown.signal, onStep),
    onStep,
    teardown,
    device: { type: deviceType, udid },
    running: undefined,
    recordings,
  };
}

/** Builds each variant of the job, then shows it in the app. */
function variantHost(host: Host, job: RenderJob, timeoutMs: number): VariantHost {
  return {
    async show(variant: VariantInput, renderId: string) {
      if (job.app === undefined)
        throw new Error("A SwiftUI job has to name its app, which its screens are drawn in.");
      const design = await host.buildInApp(job.app, job, variant);
      const app = await openApp(host, design);
      host.onStep("drawing");
      const expectation = host.signals.expect(renderId, timeoutMs);
      host.signals.publish({ renderId, library: design.library });
      return renderedUnlessCrashed(expectation, app).catch(async (error: unknown) => {
        await closeApp(host, app);
        throw error;
      });
    },
    capture: () => captureScreen(host.device.udid, host.root),
  };
}

/**
 * Ends an app that a screen may have crashed or stuck, so the next variant launches it afresh, recording anew: one
 * still running would go on asking for renders. Why it's closed matters more than ending it, so failing to is no error.
 */
async function closeApp(host: Host, { udid, bundleId }: RunningApp) {
  host.running = undefined;
  // Once stopping, the simulator may already be another Codual's.
  if (!host.teardown.signal.aborted) await simulator.terminate(udid, bundleId).catch(() => undefined);
  await host.recordings.stop();
}

/**
 * Launches the app's latest build on the current simulator, unless it is already running there, and waits until it has a
 * screen: a crash before that is the app's own, not the design's.
 */
async function openApp(host: Host, { app, hostLibrary }: InAppDesign): Promise<RunningApp> {
  const { bundleId, appPath, builtAt: build } = app;
  const { udid } = host.device;
  const { running } = host;
  const isSameApp = running?.udid === udid && running.bundleId === bundleId && running.build === build;
  // It may have crashed since it drew the last variant, which would otherwise be blamed on this one.
  if (isSameApp && isRunning(running.pid)) return running;
  host.onStep("opening");
  // A fresh launch must not pick up the last request, which may be the one that crashed the app.
  host.signals.publish(undefined);
  // The launch below ends the app running now, so its recording ends too; each launch records its own requests.
  host.running = undefined;
  await host.recordings.stop();
  // Only its own launch ends an app, so another one left running would go on asking for renders.
  if (running !== undefined && running.bundleId !== bundleId)
    await simulator.terminate(udid, running.bundleId);
  await installBuild(udid, app, host.root);
  const output = path.join(host.root, APP_OUTPUT);
  // simctl adds to the file, so a crash would otherwise get lines from an earlier launch.
  await rm(output, { force: true });
  const network = await host.recordings.start();
  const launchedAt = Date.now();
  const launchId = `launch-${launchedAt}`;
  const args = [
    ...["-VariantsRequestURL", host.signals.requestUrl, "-VariantsSignalURL", host.signals.url],
    ...["-VariantsLaunchID", launchId],
  ];
  const opening = host.signals.expect(launchId, simulator.simctlTimeout("launch") + STARTUP_TIMEOUT_MS);
  const pid = await simulator
    .launch(udid, bundleId, args, { output, environment: withHost(network.environment, hostLibrary) })
    .catch(async (error: unknown) => {
      opening.cancel();
      await host.recordings.stop();
      throw error;
    });
  const launched = { udid, bundleId, pid, appPath, launchedAt, output, network, build };
  await renderedUnlessCrashed(opening, launched).catch(async (error: unknown) => {
    await closeApp(host, launched);
    throw crashedAtLaunch(error);
  });
  host.running = launched;
  return launched;
}

/** The environment to launch the app with: the recording's, with Codual's host loaded too. */
function withHost(recording: Readonly<Record<string, string>>, hostLibrary: string) {
  const { DYLD_INSERT_LIBRARIES: recorder } = recording;
  return {
    ...recording,
    DYLD_INSERT_LIBRARIES: recorder === undefined ? hostLibrary : `${recorder}:${hostLibrary}`,
    // For the app to check, so it can leave out analytics and the like.
    CODUAL_VARIANTS: "1",
  };
}
