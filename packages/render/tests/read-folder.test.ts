import { symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readFolder, readVariants } from "../src/read-folder.js";
import { tempDir } from "./helpers/temp.js";

describe("readFolder", () => {
  it("reads files with forward-slash paths and leaves out node_modules and .git", async () => {
    const folder = await tempDir({
      "screens/Paywall.tsx": "a",
      "node_modules/x/index.js": "",
      ".git/HEAD": "",
    });
    expect(await readFolder(folder)).toEqual({ files: { "screens/Paywall.tsx": "a" }, skipped: [] });
  });

  it("reports symlinks instead of following them", async () => {
    const outside = await tempDir({ "secret.txt": "no" });
    const folder = await tempDir();
    await symlink(path.join(outside, "secret.txt"), path.join(folder, "link.txt"));
    expect(await readFolder(folder)).toEqual({ files: {}, skipped: ["link.txt"] });
  });

  it("leaves out binary files instead of corrupting them as text", async () => {
    const folder = await tempDir({ "theme.ts": "ok" });
    await writeFile(
      path.join(folder, "logo.png"),
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 255]),
    );
    await writeFile(path.join(folder, "model.bin"), Uint8Array.from([65, 0, 66]));
    expect(await readFolder(folder)).toEqual({
      files: { "theme.ts": "ok" },
      skipped: ["logo.png", "model.bin"],
    });
  });
});

describe("readVariants", () => {
  it("reads one variant per subfolder, in name order", async () => {
    const folder = await tempDir({ "wording/a.ts": "w", "compact/a.ts": "c", "notes.txt": "" });
    const variants = await readVariants(folder);
    expect(variants.map((variant) => [variant.id, variant.files])).toEqual([
      ["compact", { "a.ts": "c" }],
      ["wording", { "a.ts": "w" }],
    ]);
  });
});
