import { readFile, stat, symlink } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { syncFolder, writeInside } from "../src/harness-folder.js";
import { tempDir } from "./helpers/temp.js";

describe("syncFolder", () => {
  it("writes the files and removes what an earlier variant left behind", async () => {
    const folder = await tempDir({ "screens/Old.tsx": "old", "theme/tokens.ts": "v1" });
    await syncFolder(
      folder,
      new Map([
        ["theme/tokens.ts", "v2"],
        ["screens/New.tsx", "new"],
      ]),
    );
    expect(await readFile(path.join(folder, "theme/tokens.ts"), "utf8")).toBe("v2");
    expect(await readFile(path.join(folder, "screens/New.tsx"), "utf8")).toBe("new");
    await expect(stat(path.join(folder, "screens/Old.tsx"))).rejects.toThrow(/ENOENT/);
  });

  it("removes folders an earlier job left empty", async () => {
    const folder = await tempDir({ "Catalog0/Cards/2C.imageset/2C.png": "card", "Contents.json": "{}" });
    await syncFolder(folder, new Map([["Contents.json", "{}"]]));
    await expect(stat(path.join(folder, "Catalog0"))).rejects.toThrow(/ENOENT/);
  });

  it("leaves unchanged files untouched, so the file watcher only sees real changes", async () => {
    const folder = await tempDir({ "a.ts": "same" });
    const before = (await stat(path.join(folder, "a.ts"))).mtimeMs;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await syncFolder(folder, new Map([["a.ts", "same"]]));
    expect((await stat(path.join(folder, "a.ts"))).mtimeMs).toBe(before);
  });

  it("keeps a file whose name changed only in case", async () => {
    const folder = await tempDir({ "screens/paywall.tsx": "old" });
    await syncFolder(folder, new Map([["screens/Paywall.tsx", "new"]]));
    expect(await readFile(path.join(folder, "screens/Paywall.tsx"), "utf8")).toBe("new");
  });

  it("writes binary files", async () => {
    const folder = await tempDir();
    await syncFolder(folder, new Map([["logo.png", Uint8Array.from([137, 80, 78, 71])]]));
    expect([...(await readFile(path.join(folder, "logo.png")))]).toEqual([137, 80, 78, 71]);
  });

  it("refuses to write through a symlink that leads outside the folder", async () => {
    const outside = await tempDir();
    const folder = await tempDir();
    await symlink(outside, path.join(folder, "escape"));
    await expect(syncFolder(folder, new Map([["escape/owned.ts", "x"]]))).rejects.toThrow(
      /outside the project/,
    );
    await expect(stat(path.join(outside, "owned.ts"))).rejects.toThrow(/ENOENT/);
  });

  it("refuses paths that climb out of the folder", async () => {
    const folder = await tempDir();
    await expect(writeInside(folder, "../outside.ts", "x")).rejects.toThrow(/outside the project/);
  });

  it("refuses to remove a file outside the folder through a leftover symlink", async () => {
    const outside = await tempDir({ "keep.ts": "keep" });
    const folder = await tempDir();
    await symlink(path.join(outside, "keep.ts"), path.join(folder, "link.ts"));
    await expect(syncFolder(folder, new Map())).rejects.toThrow(/outside the project/);
    expect(await readFile(path.join(outside, "keep.ts"), "utf8")).toBe("keep");
  });
});

describe("writeInside", () => {
  it("creates missing folders", async () => {
    const folder = await tempDir();
    await writeInside(folder, "generated/signal.js", "x");
    expect(await readFile(path.join(folder, "generated/signal.js"), "utf8")).toBe("x");
  });
});
