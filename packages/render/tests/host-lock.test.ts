import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lockHarness, NO_WAIT, removeStaleLock } from "../src/host-lock.js";
import { tempDir } from "./helpers/temp.js";

// Within one test process, the lock's owner is always running, so a second claim waits unless told not to.

describe("lockHarness", () => {
  it("lets one host at a time use the harness", async () => {
    const root = await tempDir();
    const release = await lockHarness(root);
    expect(await readFile(path.join(root, "host.lock"), "utf8")).toBe(String(process.pid));
    await expect(lockHarness(root, NO_WAIT)).rejects.toThrow(
      `Another Codual preview host (process ${process.pid}) is still using`,
    );
    await release();
    await expect(stat(path.join(root, "host.lock"))).rejects.toThrow(/ENOENT/);
    await (await lockHarness(root))();
  });

  it("waits for a running host to let go, saying so once, then takes the lock", async () => {
    const root = await tempDir();
    const release = await lockHarness(root);
    const owners: string[] = [];
    let waiting: Promise<() => Promise<void>> | undefined;
    await new Promise<void>((told) => {
      const onWait = (owner: string) => {
        owners.push(owner);
        told();
      };
      waiting = lockHarness(root, { pollMs: 5, onWait });
    });
    await release();
    await (await waiting!)();
    expect(owners).toEqual([String(process.pid)]);
  });

  it("stops waiting when told to, as a renderer stopped while starting does", async () => {
    const root = await tempDir();
    const release = await lockHarness(root);
    const stop = new AbortController();
    const waiting = lockHarness(root, {
      pollMs: 5,
      signal: stop.signal,
      onWait: () => stop.abort(new Error("Stopped.")),
    });
    await expect(waiting).rejects.toThrow("Stopped.");
    await release();
  });

  it("stops waiting after the time given, and says who still holds the lock", async () => {
    const root = await tempDir();
    const release = await lockHarness(root);
    await expect(lockHarness(root, { waitMs: 30, pollMs: 5, onWait: () => {} })).rejects.toThrow(
      `process ${process.pid}`,
    );
    await release();
  });

  it("takes over a lock whose process has gone", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "host.lock"), "999999999");
    const release = await lockHarness(root);
    expect(await readFile(path.join(root, "host.lock"), "utf8")).toBe(String(process.pid));
    await release();
  });
});

describe("removing a stale lock", () => {
  it("never removes a fresh lock another host took after the dead owner was seen", async () => {
    const root = await tempDir();
    const lock = path.join(root, "host.lock");
    // Host B saw owner 999999999 dead, but host A reclaimed it first and now holds a fresh lock.
    await writeFile(lock, String(process.pid));
    await removeStaleLock(lock, "999999999");
    expect(await readFile(lock, "utf8")).toBe(String(process.pid));
    expect((await readdir(root)).sort()).toEqual(["host.lock"]);
  });

  it("leaves the lock to the process already removing it, unless that one has ended", async () => {
    const root = await tempDir();
    const lock = path.join(root, "host.lock");
    await writeFile(lock, "999999999");
    await writeFile(`${lock}.removal`, String(process.pid));
    expect(await removeStaleLock(lock, "999999999")).toBe(false);
    await expect(lockHarness(root, NO_WAIT)).rejects.toThrow("still using");
    expect((await readdir(root)).sort()).toEqual(["host.lock", "host.lock.removal"]);
    await writeFile(`${lock}.removal`, "999999999");
    await (await lockHarness(root))();
    expect(await readdir(root)).toEqual([]);
  });

  it("lets exactly one of two hosts reclaim a dead owner's lock at the same time", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "host.lock"), "999999999");
    const outcomes = await Promise.allSettled([lockHarness(root, NO_WAIT), lockHarness(root, NO_WAIT)]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await readFile(path.join(root, "host.lock"), "utf8")).toBe(String(process.pid));
    expect(await readdir(root)).toEqual(["host.lock"]);
  });
});
