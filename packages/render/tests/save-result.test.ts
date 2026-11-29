import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { saveResult } from "../src/save-result.js";
import { tempDir } from "./helpers/temp.js";

describe("saveResult", () => {
  it("writes a rendered variant's PNG", async () => {
    const out = await tempDir();
    const file = await saveResult(
      { variantId: "compact", png: Uint8Array.from([137, 80]), durationMs: 1, elements: [] },
      out,
    );
    expect(file).toBe(path.join(out, "compact.png"));
    expect([...(await readFile(file))]).toEqual([137, 80]);
  });

  it("removes an earlier run's PNG when the variant now fails", async () => {
    const out = await tempDir();
    await writeFile(path.join(out, "compact.png"), "old render");
    await saveResult({ variantId: "compact", error: "SyntaxError" }, out);
    await expect(stat(path.join(out, "compact.png"))).rejects.toThrow(/ENOENT/);
  });
});
