import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanCompose } from "../src/compose/clean.js";
import { createGradle, ensureGradle, gradleExecutable } from "../src/compose/gradle.js";
import { fakeGradle } from "./helpers/fake-gradle.js";
import { tempDir } from "./helpers/temp.js";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
});

describe("the harness's Gradle", () => {
  it("starts no build once stopped, so a job still being written can't start a daemon", async () => {
    const gradle = await fakeGradle();
    const harness = createGradle(gradle.executable, await tempDir());
    await harness.stop();
    await expect(harness.run([":variant0:variantsClasses"], 5_000)).rejects.toThrow(/stopped/);
    expect((await gradle.calls()).map((call) => call.args)).toEqual([["--stop"]]);
  });

  it("stops its first download once aborted", async () => {
    vi.stubGlobal(
      "fetch",
      (_url: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(signal.reason))),
    );
    const quit = new AbortController();
    const installing = ensureGradle(await tempDir(), quit.signal);
    setTimeout(() => quit.abort(new Error("Quit.")), 100);
    await expect(installing).rejects.toThrow("Quit.");
  });
});

describe("cleanCompose", () => {
  it("stops the harness's daemon and removes the harness", async () => {
    const cacheDir = await tempDir();
    const root = path.join(cacheDir, "harness", "compose");
    await mkdir(root, { recursive: true });
    const gradle = await fakeGradle(gradleExecutable(root));
    await cleanCompose(cacheDir);
    expect((await gradle.calls()).map((call) => call.args)).toEqual([["--stop"]]);
    await expect(stat(root)).rejects.toThrow(/ENOENT/);
  });
});
