import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanIos } from "../src/clean.js";
import {
  deleteSimulator,
  isInstalled,
  launch,
  ownSimulator,
  runSimctl,
  shutdown,
  simctlTimeout,
  terminate,
} from "../src/simulator.js";
import { type FakeDevice, fakeXcrun } from "./helpers/fake-xcrun.js";
import { tempDir } from "./helpers/temp.js";

const SOMEONE_ELSES: FakeDevice = { udid: "OTHER-1", name: "iPhone 16 Pro", state: "Booted" };
const touches = (calls: string[][], udid: string) => calls.some((call) => call.includes(udid));

describe("Codual's own simulator", () => {
  it("creates a dedicated device on the newest available runtime and never touches another one", async () => {
    const xcrun = await fakeXcrun([SOMEONE_ELSES]);
    const cacheDir = await tempDir();
    const udid = await ownSimulator(cacheDir, "iPhone 16");
    expect(await xcrun.calls()).toContainEqual([
      "simctl",
      "create",
      "Codual iPhone 16",
      "type.iPhone-16",
      "com.apple.CoreSimulator.SimRuntime.iOS-26-0",
    ]);
    expect(JSON.parse(await readFile(path.join(cacheDir, "devices.json"), "utf8"))).toEqual({
      "iPhone 16": udid,
    });
    expect(touches(await xcrun.calls(), SOMEONE_ELSES.udid)).toBe(false);
  });

  it("reuses the device it created before", async () => {
    const xcrun = await fakeXcrun([{ udid: "MINE-1", name: "Codual iPhone 16", state: "Shutdown" }]);
    const cacheDir = await tempDir({ "devices.json": JSON.stringify({ "iPhone 16": "MINE-1" }) });
    expect(await ownSimulator(cacheDir, "iPhone 16")).toBe("MINE-1");
    expect((await xcrun.calls()).some((call) => call[1] === "create")).toBe(false);
  });

  it("doesn't trust a remembered UDID whose device now has another name", async () => {
    await fakeXcrun([{ ...SOMEONE_ELSES, udid: "MINE-1" }]);
    const cacheDir = await tempDir({ "devices.json": JSON.stringify({ "iPhone 16": "MINE-1" }) });
    expect(await ownSimulator(cacheDir, "iPhone 16")).not.toBe("MINE-1");
  });

  it("launches the app and keeps its process id", async () => {
    await fakeXcrun([]);
    expect(await launch("MINE-1", "dev.variants.host", [])).toBe(4242);
  });

  it("launches the app with what it prints going, unbuffered, to a file, when asked", async () => {
    const xcrun = await fakeXcrun([]);
    expect(await launch("MINE-1", "dev.variants.host", ["-Flag"], { output: "/tmp/out.log" })).toBe(4242);
    const calls = await xcrun.calls();
    expect(calls).toContainEqual([
      "simctl",
      "launch",
      "--terminate-running-process",
      "--stdout=/tmp/out.log",
      "MINE-1",
      "dev.variants.host",
      "-Flag",
    ]);
    expect(calls).toContainEqual(["env", "SIMCTL_CHILD_NSUnbufferedIO", "YES"]);
  });

  it("launches the app with the variables it's given, and none of its own when given none", async () => {
    const xcrun = await fakeXcrun([]);
    await launch("MINE-1", "dev.variants.host", [], {
      environment: { CODUAL_REPLAY_NETLOG: "/tmp/network.jsonl" },
    });
    await launch("MINE-1", "dev.variants.host", []);
    const variables = (await xcrun.calls()).filter((call) => call[0] === "env");
    expect(variables).toEqual([["env", "SIMCTL_CHILD_CODUAL_REPLAY_NETLOG", "/tmp/network.jsonl"]]);
  });

  it("explains when no runtime supports the device type", async () => {
    await fakeXcrun([]);
    await expect(ownSimulator(await tempDir(), "iPhone 99")).rejects.toThrow(
      /No installed iOS simulator runtime/,
    );
  });

  it("only shuts down or deletes simulators with Codual's name", async () => {
    const xcrun = await fakeXcrun([SOMEONE_ELSES]);
    await shutdown(SOMEONE_ELSES.udid);
    await deleteSimulator(SOMEONE_ELSES.udid);
    await shutdown("NOT-THERE");
    expect(await xcrun.devices()).toEqual([SOMEONE_ELSES]);
    expect((await xcrun.calls()).some((call) => call[1] === "shutdown" || call[1] === "delete")).toBe(false);
  });
});

describe("cleanIos", () => {
  it("deletes Codual's simulators, both harnesses, the host app and device list, and nothing else", async () => {
    const mine: FakeDevice = { udid: "MINE-1", name: "Codual iPhone 16", state: "Booted" };
    const renamed: FakeDevice = { udid: "MINE-2", name: "Demo phone", state: "Booted" };
    const xcrun = await fakeXcrun([mine, SOMEONE_ELSES, renamed]);
    const cacheDir = await tempDir({
      "devices.json": JSON.stringify({ "iPhone 16": "MINE-1", "iPhone 16 Pro": "MINE-2" }),
      "harness/rn/package.json": "{}",
      "harness/swiftui/Variants/Package.swift": "",
      "expo-go/58.0.7/Expo Go.app/Info.plist": "",
      "other-tool/keep.txt": "keep",
    });
    expect(await cleanIos(cacheDir)).toEqual({ simulators: 2 });
    expect(await xcrun.devices()).toEqual([SOMEONE_ELSES, renamed]);
    expect(touches(await xcrun.calls(), SOMEONE_ELSES.udid)).toBe(false);
    for (const gone of ["devices.json", "harness/rn", "harness/swiftui", "expo-go", "host.lock"]) {
      await expect(stat(path.join(cacheDir, gone))).rejects.toThrow(/ENOENT/);
    }
    expect(await readFile(path.join(cacheDir, "other-tool/keep.txt"), "utf8")).toBe("keep");
  });

  it("refuses while a render host holds the simulators", async () => {
    await fakeXcrun([]);
    const cacheDir = await tempDir({ "host.lock": String(process.pid) });
    await expect(cleanIos(cacheDir)).rejects.toThrow(/Another Codual preview host/);
    await writeFile(path.join(cacheDir, "host.lock"), "999999999");
    await expect(cleanIos(cacheDir)).resolves.toEqual({ simulators: 0 });
  });
});

describe("simctl calls", () => {
  it("stop a command that hangs and say which one", async () => {
    await fakeXcrun([]);
    const started = performance.now();
    await expect(runSimctl(["hang"], 300)).rejects.toThrow("simctl hang didn't finish within 0.3 s.");
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it("give every command a deadline, with more time for booting and installing", () => {
    expect(simctlTimeout("io")).toBe(30_000);
    expect(simctlTimeout("terminate")).toBe(30_000);
    expect(simctlTimeout("bootstatus")).toBeGreaterThan(simctlTimeout("io"));
    expect(simctlTimeout("install")).toBeGreaterThan(simctlTimeout("io"));
  });
});

describe("absence versus failure", () => {
  const MISSING = { code: 2, stderr: "The operation couldn't be completed. No such file or directory\n" };
  const NOT_RUNNING = {
    code: 3,
    stderr: "Simulator device failed to terminate app.\nfound nothing to terminate\n",
  };
  const BROKEN = { code: 1, stderr: "CoreSimulatorService connection became invalid.\n" };

  it("reads simctl's 'not installed' answer as absent, and rethrows any other failure", async () => {
    await fakeXcrun([], { get_app_container: MISSING });
    expect(await isInstalled("MINE-1", "host.app")).toBe(false);
    await fakeXcrun([], { get_app_container: BROKEN });
    await expect(isInstalled("MINE-1", "host.app")).rejects.toThrow(/connection became invalid/);
    await fakeXcrun([]);
    expect(await isInstalled("MINE-1", "host.app")).toBe(true);
  });

  it("treats 'nothing to terminate' as done, and rethrows any other failure", async () => {
    await fakeXcrun([], { terminate: NOT_RUNNING });
    await expect(terminate("MINE-1", "host.app")).resolves.toBeUndefined();
    await fakeXcrun([], { terminate: BROKEN });
    await expect(terminate("MINE-1", "host.app")).rejects.toThrow(/connection became invalid/);
  });
});
