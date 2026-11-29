import { spawnSync } from "node:child_process";
import { readFile, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { claimServer, releaseAfter, WRITING_GRACE_MS } from "../src/server-lock.js";

/** The pid of a process that has already exited. */
const exitedPid = () => spawnSync(process.execPath, ["-e", ""]).pid;

describe("claiming the project for one server", () => {
  it("lets only one server hold the project until it lets go", async () => {
    const lock = path.join(await tempDir(), "server.lock");
    const [first, second] = await Promise.all([claimServer(lock), claimServer(lock)]);
    expect([first, second].filter((release) => release !== undefined)).toHaveLength(1);
    await (first ?? second)?.();
    expect(await claimServer(lock)).toBeDefined();
  });

  it("takes over a lock whose process is gone", async () => {
    const lock = path.join(await tempDir(), "server.lock");
    await writeFile(lock, String(exitedPid()));
    expect(await claimServer(lock)).toBeDefined();
    expect(await readFile(lock, "utf8")).toBe(String(process.pid));
  });

  it("leaves a newer server's lock when an older one lets go late", async () => {
    const lock = path.join(await tempDir(), "server.lock");
    const release = await claimServer(lock, exitedPid());
    const newer = await claimServer(lock);
    expect(newer).toBeDefined();
    await release?.();
    expect(await readFile(lock, "utf8")).toBe(String(process.pid));
  });

  it("lets only one of many take over a lock whose process is gone", async () => {
    const lock = path.join(await tempDir(), "server.lock");
    await writeFile(lock, String(exitedPid()));
    const claims = await Promise.all(
      Array.from({ length: 8 }, (_, index) => claimServer(lock, process.pid + index)),
    );
    expect(claims.filter((release) => release !== undefined)).toHaveLength(1);
  });

  it("leaves a lock with no pid yet while it may still be being written, and takes it over once it's old", async () => {
    const lock = path.join(await tempDir(), "server.lock");
    await writeFile(lock, "");
    expect(await claimServer(lock)).toBeUndefined();
    const long = (Date.now() - WRITING_GRACE_MS * 2) / 1000;
    await utimes(lock, long, long);
    expect(await claimServer(lock)).toBeDefined();
  });

  it("lets go of the lock only once the server has fully stopped, even when stopping failed", async () => {
    let stopped = () => {};
    const stopping = new Promise<void>((resolve) => {
      stopped = resolve;
    });
    const release = vi.fn(async () => undefined);
    const releasing = releaseAfter([stopping, Promise.reject(new Error("Port busy."))], release);
    await Promise.resolve();
    expect(release).not.toHaveBeenCalled();
    stopped();
    expect(await releasing).toEqual([new Error("Port busy.")]);
    expect(release).toHaveBeenCalledOnce();
  });
});
