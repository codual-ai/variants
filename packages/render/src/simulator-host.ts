import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { Platform } from "@codual/variants-core";
import { type LockWait, lockHarness } from "./host-lock.js";
import type { Appearance, RenderJob } from "./job.js";
import { renderEach, type VariantHost } from "./render-loop.js";
import type { Renderer } from "./renderer.js";
import * as simulator from "./simulator.js";
import type { Teardown } from "./teardown.js";
import { warmRenderer } from "./warm-renderer.js";

export const DEFAULT_DEVICE = "iPhone 16";

/** A warm host app on one of Codual's own simulators. */
export interface SimulatorHost {
  teardown: Teardown;
  device: { type: string; udid: string; appearance?: Appearance };
}

/** What one platform adds to the shared simulator lifecycle. */
export interface SimulatorEngine<H extends SimulatorHost> {
  platform: Platform;
  /** Starts the host and opens it on Codual's simulator for `deviceType`, recording every stop on `teardown`. */
  start(deviceType: string, teardown: Teardown): Promise<H>;
  /** Opens the host on Codual's simulator for `deviceType`, after the previous device was closed. */
  openDevice(host: H, deviceType: string): Promise<string>;
  /** The host app's bundle id, closed before its simulator is shut down; left out, shutting down closes it. */
  bundleId?: string;
  /** What the warm host does for each variant of `job`. */
  variantHost(host: H, job: RenderJob): VariantHost;
}

/**
 * A renderer whose host app runs on Codual's own iOS simulator. Starting takes the cache's host lock, since
 * every iOS host shares Codual's simulators; jobs render one at a time, switching the device and appearance
 * when a job asks for others.
 */
export function createSimulatorRenderer<H extends SimulatorHost>(
  engine: SimulatorEngine<H>,
  options: { cacheDir: string; device: string; onLockWait?: () => void },
): Renderer {
  return warmRenderer<H>({
    platform: engine.platform,
    async start(teardown) {
      if (process.platform !== "darwin")
        throw new Error("iOS rendering needs macOS with Xcode's simulators.");
      await teardown.add(
        await lockSimulators(options.cacheDir, {
          signal: teardown.signal,
          ...(options.onLockWait !== undefined && { onWait: options.onLockWait }),
        }),
      );
      return engine.start(options.device, teardown);
    },
    async *render(running, job) {
      if (running.device.type !== job.device) {
        await closeDevice(running.device.udid, engine.bundleId);
        running.device = { type: job.device, udid: await engine.openDevice(running, job.device) };
      }
      if (running.device.appearance !== job.appearance) {
        await simulator.setAppearance(running.device.udid, job.appearance);
        running.device.appearance = job.appearance;
      }
      yield* renderEach(job.variants, engine.variantHost(running, job));
    },
  });
}

/** Claims the cache's simulators for one host at a time; `clean` takes the same lock. */
export async function lockSimulators(cacheDir: string, wait?: LockWait): Promise<() => Promise<void>> {
  await mkdir(cacheDir, { recursive: true });
  return lockHarness(cacheDir, wait);
}

/** Boots Codual's simulator for the device type with a fixed status bar, and records how to close it. */
export async function bootDevice(
  cacheDir: string,
  deviceType: string,
  teardown: Teardown,
  bundleId?: string,
): Promise<string> {
  const udid = await simulator.ownSimulator(cacheDir, deviceType);
  // Recorded before booting, so a boot that times out still gets shut down.
  await teardown.add(() => closeDevice(udid, bundleId));
  await simulator.boot(udid, teardown.signal);
  await simulator.fixStatusBar(udid);
  return udid;
}

/** Closes the host app and shuts the simulator down; the simulator itself is kept for the next start. */
async function closeDevice(udid: string, bundleId?: string) {
  if (bundleId !== undefined) await simulator.terminate(udid, bundleId);
  await simulator.shutdown(udid);
}

/** A PNG of the simulator's screen, written through a scratch file in `folder`. */
export async function captureScreen(udid: string, folder: string): Promise<Uint8Array> {
  const file = path.join(folder, "capture.png");
  await simulator.screenshot(udid, file);
  try {
    return new Uint8Array(await readFile(file));
  } finally {
    await rm(file, { force: true });
  }
}
