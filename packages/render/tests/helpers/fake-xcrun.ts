import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach } from "vitest";
import { tempDir } from "./temp.js";

export interface FakeDevice {
  udid: string;
  name: string;
  state: "Booted" | "Shutdown";
}

const ORIGINAL_PATH = process.env.PATH;

afterEach(() => {
  process.env.PATH = ORIGINAL_PATH;
});

// A stand-in for `xcrun simctl` that keeps its devices in a JSON file and logs every call.
const SCRIPT = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const dir = path.dirname(process.argv[1]);
const stateFile = path.join(dir, "state.json");
const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
const [, , ...args] = process.argv;
fs.appendFileSync(path.join(dir, "calls.log"), JSON.stringify(args) + "\\n");
const [tool, command, ...rest] = args;
const all = () => state.devices;
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state));
if (tool !== "simctl") process.exit(2);
if (command === "hang") setInterval(() => {}, 1000);
if (command === "list" && rest[0] === "devices") {
  process.stdout.write(JSON.stringify({ devices: { "com.apple.CoreSimulator.SimRuntime.iOS-18-6": all() } }));
} else if (command === "list" && rest[0] === "runtimes") {
  process.stdout.write(JSON.stringify({ runtimes: state.runtimes }));
} else if (command === "create") {
  const udid = "NEW-" + (all().length + 1);
  all().push({ udid, name: rest[0], state: "Shutdown" });
  save();
  process.stdout.write(udid + "\\n");
} else if (command === "delete") {
  state.devices = all().filter((device) => device.udid !== rest[0]);
  save();
} else if (command === "get_app_container" || command === "terminate") {
  const outcome = (state.answers || {})[command];
  if (outcome) {
    process.stderr.write(outcome.stderr);
    process.exit(outcome.code);
  }
} else if (command === "launch") {
  const [, bundleId] = rest.filter((arg) => !arg.startsWith("--"));
  process.stdout.write(bundleId + ": 4242\\n");
  if (process.env.SIMCTL_CHILD_NSUnbufferedIO) fs.appendFileSync(path.join(dir, "calls.log"), JSON.stringify(["env", "SIMCTL_CHILD_NSUnbufferedIO", process.env.SIMCTL_CHILD_NSUnbufferedIO]) + "\\n");
} else if (command === "shutdown") {
  for (const device of all()) if (device.udid === rest[0]) device.state = "Shutdown";
  save();
}
`;

const RUNTIMES = [
  {
    identifier: "com.apple.CoreSimulator.SimRuntime.iOS-18-6",
    version: "18.6",
    isAvailable: true,
    supportedDeviceTypes: [{ name: "iPhone 16", identifier: "type.iPhone-16" }],
  },
  {
    identifier: "com.apple.CoreSimulator.SimRuntime.iOS-26-0",
    version: "26.0",
    isAvailable: true,
    supportedDeviceTypes: [{ name: "iPhone 16", identifier: "type.iPhone-16" }],
  },
  {
    identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
    version: "27.0",
    isAvailable: false,
    supportedDeviceTypes: [{ name: "iPhone 16", identifier: "type.iPhone-16" }],
  },
];

/** Puts a fake `xcrun` first on the PATH, with these devices already present. */
/** How the fake answers a command: simctl's exit code and message. */
export type FakeAnswers = Partial<
  Record<"get_app_container" | "terminate", { code: number; stderr: string }>
>;

export async function fakeXcrun(devices: FakeDevice[], answers: FakeAnswers = {}) {
  const bin = await tempDir();
  await writeFile(path.join(bin, "state.json"), JSON.stringify({ devices, runtimes: RUNTIMES, answers }));
  await writeFile(path.join(bin, "xcrun"), SCRIPT);
  await chmod(path.join(bin, "xcrun"), 0o755);
  process.env.PATH = `${bin}${path.delimiter}${ORIGINAL_PATH}`;
  return {
    async calls(): Promise<string[][]> {
      const log = await readFile(path.join(bin, "calls.log"), "utf8").catch(() => "");
      return log
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    },
    async devices(): Promise<FakeDevice[]> {
      return JSON.parse(await readFile(path.join(bin, "state.json"), "utf8")).devices;
    },
  };
}
