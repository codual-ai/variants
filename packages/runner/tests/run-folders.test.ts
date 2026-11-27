import { mkdir, utimes } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pruneRuns } from "../src/index.js";
import { runsFolderFor, runsRoot } from "../src/run-folders.js";
import { tempDir } from "./helpers/repo.js";

const DAY_S = 24 * 60 * 60;

describe("where runs are kept", () => {
  it("uses the user's cache folder on each platform", () => {
    expect(runsRoot({ platform: "darwin", env: {}, home: "/Users/me" })).toBe(
      "/Users/me/Library/Caches/codual-variants/runs",
    );
    expect(runsRoot({ platform: "linux", env: { XDG_CACHE_HOME: "/cache" }, home: "/home/me" })).toBe(
      "/cache/codual-variants/runs",
    );
    expect(runsRoot({ platform: "linux", env: { XDG_CACHE_HOME: "relative" }, home: "/home/me" })).toBe(
      "/home/me/.cache/codual-variants/runs",
    );
  });

  it("names each repository's folder by a short hash of its real path", () => {
    const host = { platform: "linux", env: {}, home: "/home/me" } as const;
    const folder = runsFolderFor("/work/app", host);
    expect(path.dirname(folder)).toBe("/home/me/.cache/codual-variants/runs");
    expect(path.basename(folder)).toMatch(/^[0-9a-f]{12}$/);
    expect(runsFolderFor("/work/other", host)).not.toBe(folder);
  });

  it("prunes only run folders older than the limit", async () => {
    const root = await tempDir();
    const [old, recent] = [path.join(root, "repo1", "aaaaaaaa"), path.join(root, "repo1", "bbbbbbbb")];
    await mkdir(old, { recursive: true });
    await mkdir(recent, { recursive: true });
    const fifteenDaysAgo = Date.now() / 1000 - 15 * DAY_S;
    await utimes(old, fifteenDaysAgo, fifteenDaysAgo);
    expect(await pruneRuns({ root })).toBe(1);
    expect(await pruneRuns({ root, olderThanDays: 0 })).toBe(1);
    expect(await pruneRuns({ root: path.join(root, "missing") })).toBe(0);
  });
});
