import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lockHarness, reclaimStaleLock } from "../src/rn/host-lock.js";
import { tempDir } from "./helpers/temp.js";

describe("lockHarness", () => {
  it("lets one host at a time use the harness", async () => {
    const root = await tempDir();
    const release = await lockHarness(root);
    expect(await readFile(path.join(root, "host.lock"), "utf8")).toBe(String(process.pid));
    await expect(lockHarness(root)).rejects.toThrow(/Another Variance render host/);
    await release();
    await expect(stat(path.join(root, "host.lock"))).rejects.toThrow(/ENOENT/);
    await (await lockHarness(root))();
  });

  it("takes over a lock whose process has gone", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "host.lock"), "999999999");
    const release = await lockHarness(root);
    expect(await readFile(path.join(root, "host.lock"), "utf8")).toBe(String(process.pid));
    await release();
  });
});

describe("reclaiming a stale lock", () => {
  it("never removes a fresh lock another host took after the dead owner was seen", async () => {
    const root = await tempDir();
    const lock = path.join(root, "host.lock");
    // Host B saw owner 999999999 dead, but host A reclaimed it first and now holds a fresh lock.
    await writeFile(lock, String(process.pid));
    await reclaimStaleLock(lock, "999999999");
    expect(await readFile(lock, "utf8")).toBe(String(process.pid));
    expect((await readdir(root)).sort()).toEqual(["host.lock"]);
  });

  it("lets exactly one of two hosts reclaim a dead owner's lock at the same time", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "host.lock"), "999999999");
    const outcomes = await Promise.allSettled([lockHarness(root), lockHarness(root)]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await readFile(path.join(root, "host.lock"), "utf8")).toBe(String(process.pid));
    expect(await readdir(root)).toEqual(["host.lock"]);
  });
});
