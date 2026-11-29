import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { claimServer } from "../src/server-lock.js";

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
});
