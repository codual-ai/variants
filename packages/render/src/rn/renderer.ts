import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { defaultCacheDir } from "../cache.js";
import { syncFolder, writeInside } from "../harness-folder.js";
import {
  type Appearance,
  parseJob,
  type RenderJob,
  type RenderJobInput,
  type RenderResult,
  type VariantInput,
} from "../job.js";
import { createQueue } from "../queue.js";
import { renderEach } from "../render-loop.js";
import type { Renderer } from "../renderer.js";
import { createTeardown, type Teardown } from "../teardown.js";
import { EXPO_GO, ensureExpoGo } from "./expo-go.js";
import {
  EMPTY_ENTRY,
  ENTRY_MODULE,
  entryModule,
  ROUTES_FILE,
  routesFile,
  SIGNAL_MODULE,
  signalModule,
} from "./generated.js";
import { type HarnessProject, harnessRoot, prepareHarness } from "./harness-project.js";
import { lockHarness } from "./host-lock.js";
import { type Metro, startMetro } from "./metro.js";
import { type SignalServer, startSignalServer } from "./signal-server.js";
import * as simulator from "./simulator.js";
import { packageStubFiles, planStubs } from "./stubs.js";

export const DEFAULT_DEVICE = "iPhone 16";
const DEFAULT_VARIANT_TIMEOUT_MS = 20_000;
// The first launch bundles everything from a cold Metro cache.
const LAUNCH_TIMEOUT_MS = 180_000;
// Expo Go's first-run tour, floating dev button and shake menu would cover the screen.
const EXPO_GO_DEFAULTS = {
  EXDevMenuIsOnboardingFinished: true,
  EXDevMenuShowFloatingActionButton: false,
  EXDevMenuMotionGestureEnabled: false,
  EXDevMenuTouchGestureEnabled: false,
  EXHomeIsNuxFinishedDefaultsKey: true,
  EXKernelDisableNuxDefaultsKey: true,
};

export interface ReactNativeRendererOptions {
  /** The simulator device type to warm up, such as "iPhone 16". */
  device?: string;
  /** Where the harness, the host app and the simulator list live. */
  cacheDir?: string;
  /** How long one variant may take before it counts as failed. */
  variantTimeoutMs?: number;
}

/** What runs on the Mac: the harness, the host app's copy, Metro and the signal server. */
interface Services {
  project: HarnessProject;
  appPath: string;
  signals: SignalServer;
  metro: Metro;
}

interface Host extends Services {
  teardown: Teardown;
  device: { type: string; udid: string; appearance?: Appearance };
}

/**
 * Renders React Native screens on iOS: Expo Go on Variance's own simulator, fed by Metro from Variance's
 * own harness project. Each variant's files are swapped in with Fast Refresh, and the app reports when that
 * exact render has been drawn before the screenshot is taken. Jobs render one at a time.
 */
export function createReactNativeRenderer(options: ReactNativeRendererOptions = {}): Renderer {
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const variantTimeoutMs = options.variantTimeoutMs ?? DEFAULT_VARIANT_TIMEOUT_MS;
  const inTurn = createQueue();
  let teardown: Teardown | undefined;
  let host: Promise<Host> | undefined;

  return {
    platform: "react-native",
    async start() {
      if (host === undefined) {
        teardown = createTeardown();
        host = startHost(cacheDir, options.device ?? DEFAULT_DEVICE, teardown);
      }
      const starting = host;
      try {
        await starting;
      } catch (error) {
        // A failed start has already stopped what it started, so the next start begins afresh.
        if (host === starting) [host, teardown] = [undefined, undefined];
        throw error;
      }
    },
    render(input: RenderJobInput): AsyncGenerator<RenderResult> {
      const job = parseJob(input);
      const starting = host;
      if (starting === undefined) throw new Error("Call start() before render().");
      return inTurn(async function* () {
        const running = await starting;
        if (running.device.type !== job.device) await switchDevice(cacheDir, running, job.device);
        if (running.device.appearance !== job.appearance) {
          await simulator.setAppearance(running.device.udid, job.appearance);
          running.device.appearance = job.appearance;
        }
        yield* renderEach(job.variants, {
          show: (variant, renderId) => show(running, job, variant, renderId, variantTimeoutMs),
          capture: () => capture(running),
        });
      });
    },
    async stop() {
      // Also stops a host that is still starting: whatever it has started so far, and the rest as it starts.
      const stopping = teardown;
      teardown = undefined;
      host = undefined;
      await stopping?.stopAll();
    },
  };
}

async function startHost(cacheDir: string, deviceType: string, teardown: Teardown): Promise<Host> {
  if (process.platform !== "darwin") {
    throw new Error("React Native rendering needs macOS with Xcode's simulators.");
  }
  try {
    const root = harnessRoot(cacheDir);
    await mkdir(root, { recursive: true });
    await teardown.add(await lockHarness(root));
    const project = await prepareHarness(cacheDir);
    const appPath = await ensureExpoGo(cacheDir);
    const signals = await startSignalServer();
    await teardown.add(() => signals.close());
    await clearScreen(project.root);
    const metro = await startMetro(project.root, teardown);
    const services: Services = { project, appPath, signals, metro };
    const udid = await openDevice(cacheDir, services, deviceType, teardown);
    return { ...services, teardown, device: { type: deviceType, udid } };
  } catch (error) {
    await teardown.stopAll();
    throw error;
  }
}

/** Empties the screen from a previous run, so the first bundle is small and nothing stale is shown. */
async function clearScreen(root: string) {
  await writeInside(root, path.join("generated", ROUTES_FILE), routesFile({}, []));
  await syncFolder(path.join(root, "stubs"), new Map());
  await syncFolder(path.join(root, "screen"), new Map());
  await writeInside(root, path.join("generated", ENTRY_MODULE), EMPTY_ENTRY);
}

/** Boots Variance's simulator for the device type and opens the harness in Expo Go on it. */
async function openDevice(
  cacheDir: string,
  host: Services,
  deviceType: string,
  teardown: Teardown,
): Promise<string> {
  const udid = await simulator.ownSimulator(cacheDir, deviceType);
  // Recorded before booting, so a boot that times out still gets shut down.
  await teardown.add(() => closeDevice(udid));
  await simulator.boot(udid);
  await simulator.fixStatusBar(udid);
  if (!(await simulator.isInstalled(udid, EXPO_GO.bundleId))) await simulator.install(udid, host.appPath);
  await simulator.writeDefaults(udid, EXPO_GO.bundleId, EXPO_GO_DEFAULTS);
  const renderId = `launch-${randomUUID()}`;
  const launched = host.signals.expect(renderId, LAUNCH_TIMEOUT_MS);
  try {
    await writeSignal(host, renderId);
    await simulator.launch(udid, EXPO_GO.bundleId, ["--initialUrl", `exp://127.0.0.1:${host.metro.port}`]);
  } catch (error) {
    launched.cancel();
    throw error;
  }
  await launched.rendered;
  return udid;
}

async function switchDevice(cacheDir: string, host: Host, deviceType: string) {
  await closeDevice(host.device.udid);
  host.device = { type: deviceType, udid: await openDevice(cacheDir, host, deviceType, host.teardown) };
}

/** Closes the host app and shuts the simulator down; the simulator itself is kept for the next start. */
async function closeDevice(udid: string) {
  await simulator.terminate(udid, EXPO_GO.bundleId);
  await simulator.shutdown(udid);
}

/**
 * Writes the variant's files in the order Metro needs them: routes, stubs, the screen, the entry, and last
 * the render id, so the app reports this id only once the files before it have reached it.
 */
async function show(host: Host, job: RenderJob, variant: VariantInput, renderId: string, timeoutMs: number) {
  const { root } = host.project;
  const files = new Map([...Object.entries(job.files), ...Object.entries(variant.files)]);
  const plan = planStubs({ sources: [...files], aliases: job.aliases, provided: host.project.provided });
  const screen = new Map<string, string | Uint8Array>([...plan.screenFiles, ...files]);
  const expectation = host.signals.expect(renderId, timeoutMs);
  try {
    await writeInside(
      root,
      path.join("generated", ROUTES_FILE),
      routesFile(job.aliases, plan.packages.keys()),
    );
    await syncFolder(path.join(root, "stubs"), packageStubFiles(plan));
    await syncFolder(path.join(root, "screen"), screen);
    await writeInside(root, path.join("generated", ENTRY_MODULE), entryModule(job.entry, job.component));
    await writeSignal(host, renderId);
  } catch (error) {
    expectation.cancel();
    throw error;
  }
  await expectation.rendered.catch((error: unknown) => {
    // Metro names files by their place in the harness; the caller knows them by their job paths.
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.replaceAll(`${path.join(root, "screen")}${path.sep}`, ""));
  });
}

const writeSignal = (host: Services, renderId: string) =>
  writeInside(
    host.project.root,
    path.join("generated", SIGNAL_MODULE),
    signalModule(renderId, host.signals.url),
  );

async function capture(host: Host): Promise<Uint8Array> {
  const file = path.join(host.project.root, "capture.png");
  await simulator.screenshot(host.device.udid, file);
  try {
    return new Uint8Array(await readFile(file));
  } finally {
    await rm(file, { force: true });
  }
}
