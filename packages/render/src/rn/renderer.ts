import { randomUUID } from "node:crypto";
import path from "node:path";
import { defaultCacheDir } from "../cache.js";
import { syncFolder, writeInside } from "../harness-folder.js";
import type { RenderJob, VariantInput } from "../job.js";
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
import { type HarnessProject, prepareHarness } from "./harness-project.js";
import { type Metro, startMetro } from "./metro.js";
import { packageStubFiles, planStubs } from "./stubs.js";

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
  /** Told once, when another Codual process holds the simulators and this renderer starts waiting for them. */
  onLockWait?: () => void;
}

interface Host extends SimulatorHost {
  project: HarnessProject;
  appPath: string;
  signals: SignalServer;
  metro: Metro;
}

/**
 * Renders React Native screens on iOS: Expo Go on Codual's own simulator, fed by Metro from Codual's
 * own harness project. Each variant's files are swapped in with Fast Refresh, and the app reports when that
 * exact render has been drawn before the screenshot is taken. Jobs render one at a time.
 */
export function createReactNativeRenderer(options: ReactNativeRendererOptions = {}): Renderer {
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const variantTimeoutMs = options.variantTimeoutMs ?? DEFAULT_VARIANT_TIMEOUT_MS;
  return createSimulatorRenderer<Host>(
    {
      platform: "react-native",
      bundleId: EXPO_GO.bundleId,
      start: (deviceType, teardown) => startHost(cacheDir, deviceType, teardown),
      openDevice: (host, deviceType) => openDevice(cacheDir, host, deviceType, host.teardown),
      variantHost: (host, job) => ({
        show: (variant, renderId) => show(host, job, variant, renderId, variantTimeoutMs),
        capture: () => captureScreen(host.device.udid, host.project.root),
      }),
    },
    {
      cacheDir,
      device: options.device ?? DEFAULT_DEVICE,
      ...(options.onLockWait !== undefined && { onLockWait: options.onLockWait }),
    },
  );
}

async function startHost(cacheDir: string, deviceType: string, teardown: Teardown): Promise<Host> {
  const project = await prepareHarness(cacheDir);
  const appPath = await ensureExpoGo(cacheDir, EXPO_GO, teardown.signal);
  const signals = await startSignalServer();
  await teardown.add(() => signals.close());
  await clearScreen(project.root);
  const metro = await startMetro(project.root, teardown);
  const services = { project, appPath, signals, metro, teardown };
  const udid = await openDevice(cacheDir, services, deviceType, teardown);
  return { ...services, device: { type: deviceType, udid } };
}

/** Empties the screen from a previous run, so the first bundle is small and nothing stale is shown. */
async function clearScreen(root: string) {
  await writeInside(root, path.join("generated", ROUTES_FILE), routesFile({}, []));
  await syncFolder(path.join(root, "stubs"), new Map());
  await syncFolder(path.join(root, "screen"), new Map());
  await writeInside(root, path.join("generated", ENTRY_MODULE), EMPTY_ENTRY);
}

/** Boots Codual's simulator for the device type and opens the harness in Expo Go on it. */
async function openDevice(
  cacheDir: string,
  host: Omit<Host, "device">,
  deviceType: string,
  teardown: Teardown,
): Promise<string> {
  const udid = await bootDevice(cacheDir, deviceType, EXPO_GO.bundleId, teardown);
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
  return expectation.rendered.catch((error: unknown) => {
    // Metro names files by their place in the harness; the caller knows them by their job paths.
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.replaceAll(`${path.join(root, "screen")}${path.sep}`, ""));
  });
}

const writeSignal = (host: Pick<Host, "project" | "signals">, renderId: string) =>
  writeInside(
    host.project.root,
    path.join("generated", SIGNAL_MODULE),
    signalModule(renderId, host.signals.url),
  );
