import { access, mkdir, rm } from "node:fs/promises";
import { lockHarness, NO_WAIT } from "../host-lock.js";
import { createGradle, gradleExecutable } from "./gradle.js";
import { harnessRoot } from "./harness-project.js";

/**
 * Removes the Compose harness: its Gradle, Gradle home, downloads and build outputs. A daemon a crashed
 * session left behind is stopped first. Refuses while a render host is using the harness.
 */
export async function cleanCompose(cacheDir: string): Promise<void> {
  const root = harnessRoot(cacheDir);
  await mkdir(root, { recursive: true });
  const release = await lockHarness(root, NO_WAIT);
  try {
    const executable = gradleExecutable(root);
    const downloaded = await access(executable).then(
      () => true,
      () => false,
    );
    // Only the harness's own Gradle home is asked to stop, so no other project's daemon is touched.
    if (downloaded) await createGradle(executable, root).stop();
    await rm(root, { recursive: true, force: true });
  } catch (error) {
    await release();
    throw error;
  }
}
