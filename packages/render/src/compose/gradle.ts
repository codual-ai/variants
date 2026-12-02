import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Pinned and checked: the distribution is downloaded once into the harness and never from anywhere else.
const GRADLE_VERSION = "9.8.2";
const GRADLE_URL = `https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip`;
const GRADLE_SHA256 = "21bd5da2de49b642904077f38c0efdc7778e92b3ed0889392dca61b97e389607";
const DISTRIBUTION_FOLDER = "gradle-dist";
const MAX_OUTPUT_CHARS = 200_000;
const STOP_TIMEOUT_MS = 60_000;
const KILL_GRACE_MS = 10_000;

/** The Android SDK platform the harness compiles against. */
const COMPILE_SDK = "android-36";

export interface Gradle {
  /**
   * Runs one build with the harness's warm daemon and resolves with its output (the end, if very long). A
   * failed build is an outcome to read, not an error.
   */
  run(args: readonly string[], timeoutMs: number): Promise<string>;
  /** Cancels a build in progress and stops the daemons of the harness's own Gradle home, and no others. */
  stop(): Promise<void>;
}

/**
 * Gradle for the harness, with its own Gradle home inside the harness, so it never shares daemons, caches
 * or settings with the user's other projects.
 */
export function createGradle(executable: string, root: string, sdk?: string): Gradle {
  const env = {
    ...process.env,
    GRADLE_USER_HOME: path.join(root, "gradle-home"),
    ...(sdk === undefined ? {} : { ANDROID_HOME: sdk }),
  };
  let building: ChildProcess | undefined;
  let stopped = false;
  return {
    run(args, timeoutMs) {
      // A job still being written when the renderer stopped must not start a daemon after it.
      if (stopped) return Promise.reject(new Error("The renderer was stopped."));
      return new Promise((resolve, reject) => {
        const child = spawn(executable, ["--project-dir", root, "--console=plain", ...args], {
          cwd: root,
          env,
          stdio: ["ignore", "pipe", "pipe"],
        });
        building = child;
        let output = "";
        const keep = (chunk: Buffer) => {
          output = (output + chunk.toString()).slice(-MAX_OUTPUT_CHARS);
        };
        child.stdout.on("data", keep);
        child.stderr.on("data", keep);
        let timedOut = false;
        let forceKill: NodeJS.Timeout | undefined;
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill("SIGTERM");
          forceKill = setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS);
        }, timeoutMs);
        const settle = () => {
          clearTimeout(timer);
          clearTimeout(forceKill);
        };
        child.once("error", (error) => {
          settle();
          reject(new Error(`Couldn't run Gradle (${executable}): ${error.message}`));
        });
        child.once("close", () => {
          settle();
          if (building === child) building = undefined;
          if (timedOut) output += `\nThe build didn't finish within ${timeoutMs / 1000} s.`;
          resolve(output);
        });
      });
    },
    async stop() {
      // Killing the client makes the daemon cancel the build; the daemon itself is stopped by `--stop`.
      stopped = true;
      building?.kill("SIGKILL");
      await run(executable, ["--stop"], { cwd: root, env, timeout: STOP_TIMEOUT_MS });
    },
  };
}

/** The Android SDK: `ANDROID_HOME`, `ANDROID_SDK_ROOT`, or where Android Studio puts it. */
export async function findAndroidSdk(): Promise<string> {
  const fromEnv = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  const sdk =
    fromEnv ||
    (process.platform === "darwin"
      ? path.join(homedir(), "Library", "Android", "sdk")
      : path.join(homedir(), "Android", "Sdk"));
  try {
    await access(path.join(sdk, "platforms", COMPILE_SDK));
  } catch {
    throw new Error(
      `Compose rendering needs the Android SDK with the ${COMPILE_SDK} platform, which isn't in ${sdk}. Install it with Android Studio's SDK Manager, or set ANDROID_HOME.`,
    );
  }
  return sdk;
}

export const gradleExecutable = (root: string) =>
  path.join(root, DISTRIBUTION_FOLDER, `gradle-${GRADLE_VERSION}`, "bin", "gradle");

/**
 * The pinned Gradle in the harness, downloaded and checked against its SHA-256 the first time. Aborting `signal`
 * stops the download.
 */
export async function ensureGradle(root: string, signal?: AbortSignal): Promise<string> {
  const executable = gradleExecutable(root);
  try {
    await access(executable);
    return executable;
  } catch {
    // Not downloaded yet.
  }
  const folder = path.join(root, DISTRIBUTION_FOLDER);
  const staging = path.join(folder, `staging-${randomUUID()}`);
  const zip = `${staging}.zip`;
  await mkdir(folder, { recursive: true });
  try {
    const response = await fetch(GRADLE_URL, { signal: signal ?? null });
    if (!response.ok)
      throw new Error(`Downloading Gradle ${GRADLE_VERSION} failed: HTTP ${response.status}.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== GRADLE_SHA256)
      throw new Error(`The Gradle ${GRADLE_VERSION} download doesn't match its checksum.`);
    await writeFile(zip, bytes);
    await run("unzip", ["-q", zip, "-d", staging]);
    await rename(path.join(staging, `gradle-${GRADLE_VERSION}`), path.dirname(path.dirname(executable)));
  } finally {
    await rm(zip, { force: true });
    await rm(staging, { recursive: true, force: true });
  }
  return executable;
}
