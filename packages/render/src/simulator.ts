import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { Appearance } from "./job.js";
import { isMissingFile } from "./missing-file.js";

const run = promisify(execFile);
const DEVICE_PREFIX = "Codual ";
export const REGISTRY_FILE = "devices.json";

const devicesSchema = z.object({
  devices: z.record(z.string(), z.array(z.object({ udid: z.string(), name: z.string(), state: z.string() }))),
});
const runtimesSchema = z.object({
  runtimes: z.array(
    z.object({
      identifier: z.string(),
      version: z.string(),
      isAvailable: z.boolean(),
      platform: z.string().optional(),
      supportedDeviceTypes: z.array(z.object({ name: z.string(), identifier: z.string() })),
    }),
  ),
});
// Which simulators Codual created, by device type. Only these are ever booted, changed or deleted.
const registrySchema = z.record(z.string(), z.string());

const DEFAULT_TIMEOUT_MS = 30_000;
// A hung simulator command fails the step instead of holding the render forever. Booting a fresh device and
// installing the host app are the slow ones.
const TIMEOUTS_MS: Readonly<Record<string, number>> = {
  bootstatus: 300_000,
  create: 60_000,
  install: 180_000,
  // The first launch after installing the host app on a fresh simulator takes well over 30 s.
  launch: 120_000,
  io: 30_000,
};

/** How long `simctl <command>` may run before it is stopped. */
export const simctlTimeout = (command: string) => TIMEOUTS_MS[command] ?? DEFAULT_TIMEOUT_MS;

/**
 * Runs `xcrun simctl`, stopping it after `timeoutMs` with an error that names the command, or once `signal` aborts
 * with the abort's reason.
 */
export async function runSimctl(
  args: readonly string[],
  timeoutMs: number,
  signal?: AbortSignal,
  env?: NodeJS.ProcessEnv,
): Promise<string> {
  try {
    const { stdout } = await run("xcrun", ["simctl", ...args], {
      maxBuffer: 32 * 1024 * 1024,
      ...(env !== undefined && { env }),
      timeout: timeoutMs,
      killSignal: "SIGKILL",
      ...(signal !== undefined && { signal }),
    });
    return stdout;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof Error && "killed" in error && error.killed === true) {
      throw new Error(`simctl ${args[0]} didn't finish within ${timeoutMs / 1000} s.`);
    }
    throw error;
  }
}

const simctl = (...args: string[]) => runSimctl(args, simctlTimeout(args[0] ?? ""));

/** Codual's own simulator for a device type: the one it created before, or a new one. */
export async function ownSimulator(cacheDir: string, deviceType: string): Promise<string> {
  const registry = await readRegistry(cacheDir);
  const known = registry[deviceType];
  if (known !== undefined && (await findSimulator(known))?.name === DEVICE_PREFIX + deviceType) return known;
  const udid = await createSimulator(deviceType);
  await writeRegistry(cacheDir, { ...registry, [deviceType]: udid });
  return udid;
}

/** Every simulator Codual created with this cache, by UDID. */
export async function ownedSimulators(cacheDir: string): Promise<string[]> {
  return Object.values(await readRegistry(cacheDir));
}

async function readRegistry(cacheDir: string): Promise<Record<string, string>> {
  try {
    return registrySchema.parse(JSON.parse(await readFile(path.join(cacheDir, REGISTRY_FILE), "utf8")));
  } catch (error) {
    if (isMissingFile(error)) return {};
    throw error;
  }
}

async function writeRegistry(cacheDir: string, registry: Record<string, string>) {
  await mkdir(cacheDir, { recursive: true });
  await writeFile(path.join(cacheDir, REGISTRY_FILE), `${JSON.stringify(registry, null, 2)}\n`);
}

/** The simulator with this UDID, or undefined if it no longer exists. */
async function findSimulator(udid: string) {
  const { devices } = devicesSchema.parse(JSON.parse(await simctl("list", "devices", "-j")));
  return Object.values(devices)
    .flat()
    .find((device) => device.udid === udid);
}

/** Creates the simulator on the newest iOS runtime that supports the device type. */
async function createSimulator(deviceType: string): Promise<string> {
  const { runtimes } = runtimesSchema.parse(JSON.parse(await simctl("list", "runtimes", "-j")));
  const candidates = runtimes
    .filter((runtime) => runtime.isAvailable && runtime.identifier.includes("SimRuntime.iOS"))
    .flatMap((runtime) => {
      const type = runtime.supportedDeviceTypes.find((supported) => supported.name === deviceType);
      return type === undefined ? [] : [{ runtime, type }];
    })
    .sort((a, b) => compareVersions(b.runtime.version, a.runtime.version));
  const newest = candidates[0];
  if (newest === undefined) {
    throw new Error(
      `No installed iOS simulator runtime supports "${deviceType}". Install one in Xcode's settings.`,
    );
  }
  const udid = await simctl(
    "create",
    DEVICE_PREFIX + deviceType,
    newest.type.identifier,
    newest.runtime.identifier,
  );
  return udid.trim();
}

const compareVersions = (a: string, b: string) => {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

/** Boots the simulator if needed and waits until it has finished booting, or `signal` aborts. */
export async function boot(udid: string, signal: AbortSignal): Promise<void> {
  await runSimctl(["bootstatus", udid, "-b"], simctlTimeout("bootstatus"), signal);
}

export async function setAppearance(udid: string, appearance: Appearance): Promise<void> {
  await simctl("ui", udid, "appearance", appearance);
}

/** A fixed status bar, so screenshots differ only where the screen does. */
export async function fixStatusBar(udid: string): Promise<void> {
  await simctl(
    "status_bar",
    udid,
    "override",
    "--time",
    "9:41",
    "--batteryState",
    "charged",
    "--batteryLevel",
    "100",
    "--cellularBars",
    "4",
    "--wifiBars",
    "3",
  );
}

// What simctl says when the app isn't there or isn't running; any other failure is a real error.
const NOT_INSTALLED = /No such file or directory/;
const NOT_RUNNING = /found nothing to terminate|current state: Shut/;

/** simctl's own message for a failed call, or "" for a failure that isn't simctl's answer (a timeout). */
const simctlMessage = (error: unknown) =>
  error instanceof Error && "stderr" in error && typeof error.stderr === "string" ? error.stderr : "";

/** Where the simulator keeps the app it has installed; undefined when it has none. */
export async function installedPath(udid: string, bundleId: string): Promise<string | undefined> {
  try {
    return (await simctl("get_app_container", udid, bundleId)).trim();
  } catch (error) {
    if (NOT_INSTALLED.test(simctlMessage(error))) return undefined;
    throw error;
  }
}

export const isInstalled = async (udid: string, bundleId: string): Promise<boolean> =>
  (await installedPath(udid, bundleId)) !== undefined;

export async function install(udid: string, appPath: string): Promise<void> {
  await simctl("install", udid, appPath);
}

export async function writeDefaults(udid: string, bundleId: string, defaults: Record<string, boolean>) {
  for (const [key, value] of Object.entries(defaults)) {
    await simctl("spawn", udid, "defaults", "write", bundleId, key, "-bool", value ? "YES" : "NO");
  }
}

// simctl prints `<bundle id>: <pid>` for the process it launched.
const LAUNCHED_PID = /: (\d+)$/;

export interface LaunchOptions {
  /** Where what the app prints goes, not held back in a buffer, so the lines just before a crash are in it. */
  output?: string;
  /** Variables the app is launched with. */
  environment?: Readonly<Record<string, string>>;
}

// simctl hands a variable named SIMCTL_CHILD_<NAME> to the app as <NAME>.
const CHILD_PREFIX = "SIMCTL_CHILD_";

/** Launches the app afresh and returns its process id. */
export async function launch(
  udid: string,
  bundleId: string,
  args: readonly string[],
  { output, environment = {} }: LaunchOptions = {},
): Promise<number> {
  const printing = output === undefined ? [] : [`--stdout=${output}`];
  const launching = ["launch", "--terminate-running-process", ...printing, udid, bundleId, ...args];
  // NSUnbufferedIO makes Foundation write the app's output at once.
  const appEnvironment = { ...environment, ...(output !== undefined && { NSUnbufferedIO: "YES" }) };
  const said = (
    await runSimctl(launching, simctlTimeout("launch"), undefined, simctlEnvironment(appEnvironment))
  ).trim();
  const pid = Number(LAUNCHED_PID.exec(said)?.[1]);
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error(`simctl launch named no process: ${said}`);
  return pid;
}

/** simctl's environment, handing it `appEnvironment` for the app; simctl's own when there's nothing to hand. */
function simctlEnvironment(appEnvironment: Readonly<Record<string, string>>): NodeJS.ProcessEnv | undefined {
  const entries = Object.entries(appEnvironment);
  if (entries.length === 0) return undefined;
  return {
    ...process.env,
    ...Object.fromEntries(entries.map(([name, value]) => [`${CHILD_PREFIX}${name}`, value])),
  };
}

export async function terminate(udid: string, bundleId: string): Promise<void> {
  try {
    await simctl("terminate", udid, bundleId);
  } catch (error) {
    // Not running is the state we want.
    if (!NOT_RUNNING.test(simctlMessage(error))) throw error;
  }
}

export async function screenshot(udid: string, file: string): Promise<void> {
  await simctl("io", udid, "screenshot", "--type=png", file);
}

// Shutting down and deleting check the name too: a simulator renamed since Codual made it is left alone.
export async function shutdown(udid: string): Promise<void> {
  const simulator = await findSimulator(udid);
  if (simulator?.name.startsWith(DEVICE_PREFIX) && simulator.state === "Booted")
    await simctl("shutdown", udid);
}

export async function deleteSimulator(udid: string): Promise<void> {
  const simulator = await findSimulator(udid);
  if (simulator?.name.startsWith(DEVICE_PREFIX)) await simctl("delete", udid);
}
