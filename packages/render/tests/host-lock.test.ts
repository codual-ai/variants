import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lockHarness } from "../src/rn/host-lock.js";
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
