import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { lockHarness } from "../host-lock.js";
import { EXPO_GO_FOLDER } from "./expo-go.js";
import { harnessRoot } from "./harness-project.js";
import { deleteSimulator, ownedSimulators, REGISTRY_FILE, shutdown } from "./simulator.js";

/**
 * Removes what the React Native renderer keeps in the cache: the simulators it created, its harness with
 * the installed packages, and the host app. Refuses while a render host is using the harness.
 */
export async function cleanReactNative(cacheDir: string): Promise<{ simulators: number }> {
  const root = harnessRoot(cacheDir);
  await mkdir(root, { recursive: true });
  const release = await lockHarness(root);
  try {
    const simulators = await ownedSimulators(cacheDir);
    for (const udid of simulators) {
      await shutdown(udid);
      await deleteSimulator(udid);
    }
    await rm(path.join(cacheDir, REGISTRY_FILE), { force: true });
    await rm(path.join(cacheDir, EXPO_GO_FOLDER), { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
    return { simulators: simulators.length };
  } catch (error) {
    await release();
    throw error;
  }
}
