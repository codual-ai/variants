import { rm } from "node:fs/promises";
import path from "node:path";
import { NO_WAIT } from "./host-lock.js";
import { EXPO_GO_FOLDER } from "./rn/expo-go.js";
import { harnessRoot as reactNativeHarness } from "./rn/harness-project.js";
import { deleteSimulator, ownedSimulators, REGISTRY_FILE, shutdown } from "./simulator.js";
import { lockSimulators } from "./simulator-host.js";
import { harnessRoot as swiftUIHarness } from "./swiftui/in-app-host.js";

/**
 * Removes what the iOS renderers keep in the cache: the simulators Codual created, the React Native harness with its
 * packages and builds, the builds of SwiftUI apps, and Expo Go. Refuses while a render host is running.
 */
export async function cleanIos(cacheDir: string): Promise<{ simulators: number }> {
  const release = await lockSimulators(cacheDir, NO_WAIT);
  try {
    const simulators = await ownedSimulators(cacheDir);
    for (const udid of simulators) {
      await shutdown(udid);
      await deleteSimulator(udid);
    }
    await rm(path.join(cacheDir, REGISTRY_FILE), { force: true });
    await rm(path.join(cacheDir, EXPO_GO_FOLDER), { recursive: true, force: true });
    for (const harness of [reactNativeHarness(cacheDir), swiftUIHarness(cacheDir)]) {
      await rm(harness, { recursive: true, force: true });
    }
    return { simulators: simulators.length };
  } finally {
    await release();
  }
}
