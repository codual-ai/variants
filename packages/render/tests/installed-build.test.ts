import { describe, expect, it } from "vitest";
import type { AppBuild } from "../src/swiftui/app-build.js";
import { installBuild } from "../src/swiftui/installed-build.js";
import { type FakeAnswers, fakeXcrun } from "./helpers/fake-xcrun.js";
import { tempDir } from "./helpers/temp.js";

const BUILD: AppBuild = {
  appPath: "/My.app",
  bundleId: "my.app",
  moduleName: "My",
  builtAt: 1,
  compileArguments: [],
  moduleOf: new Map(),
};

/** How many times `builds` are installed, one after another, on a simulator that answers with `answers`. */
async function installsOf(builds: readonly AppBuild[], answers?: FakeAnswers) {
  const xcrun = await fakeXcrun([], answers);
  const folder = await tempDir();
  for (const build of builds) await installBuild("MINE-1", build, folder);
  return (await xcrun.calls()).filter(([, command]) => command === "install").length;
}

describe("installing a build", () => {
  it("is skipped while the same one is on the simulator, and not for a new one", async () => {
    expect(await installsOf([BUILD, BUILD])).toBe(1);
    expect(await installsOf([BUILD, { ...BUILD, builtAt: 2 }])).toBe(2);
  });

  it("happens again when the simulator no longer has it", async () => {
    const gone = { get_app_container: { code: 2, stderr: "No such file or directory" } };
    expect(await installsOf([BUILD, BUILD], gone)).toBe(2);
  });
});
