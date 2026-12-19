import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AppBuild } from "../src/swiftui/app-build.js";
import { saveBuild, savedBuild } from "../src/swiftui/saved-build.js";
import { tempDir } from "./helpers/temp.js";

/** A note of an app that was built, in a folder of its own. */
async function noted() {
  const folder = await tempDir();
  const note = path.join(folder, "note.json");
  const app: AppBuild = {
    appPath: path.join(folder, "My.app"),
    bundleId: "my.app",
    moduleName: "My",
    builtAt: 1,
    compileArguments: ["-DDEBUG"],
    moduleOf: new Map([["/app/Home.swift", "My"]]),
  };
  await writeFile(app.appPath, "");
  // The build knows more of its app than the note keeps.
  await saveBuild(note, "code 1", { app: { ...app, simulatorSdk: "/sdk" } as AppBuild });
  return { note, app };
}

describe("a saved build", () => {
  it("gives back the app built from the same code", async () => {
    const { note, app } = await noted();
    expect(await savedBuild(note, "code 1")).toEqual({ app });
  });

  it("is none once the code has changed, its app is gone, or its note can't be read", async () => {
    const { note, app } = await noted();
    expect(await savedBuild(note, "code 2")).toBeUndefined();
    await rm(app.appPath);
    expect(await savedBuild(note, "code 1")).toBeUndefined();
    await writeFile(note, "{");
    expect(await savedBuild(note, "code 1")).toBeUndefined();
  });

  it("remembers a project that makes no app", async () => {
    const note = path.join(await tempDir(), "note.json");
    await saveBuild(note, "code 1", { app: undefined });
    expect(await savedBuild(note, "code 1")).toEqual({ app: undefined });
  });
});
