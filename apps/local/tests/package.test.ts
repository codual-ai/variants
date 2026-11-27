import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const run = promisify(execFile);
const APP = fileURLToPath(new URL("../", import.meta.url));
const packedSchema = z.array(z.object({ files: z.array(z.object({ path: z.string() })) })).length(1);

describe("the published package", () => {
  it("ships the Codual Variants skill beside the CLI, which reads it from there", {
    timeout: 180_000,
  }, async () => {
    await run("pnpm", ["--filter", "@codual/variants...", "run", "build"], { cwd: APP });
    const { stdout } = await run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: APP });
    const files = packedSchema.parse(JSON.parse(stdout))[0]?.files.map((file) => file.path);
    expect(files).toEqual(expect.arrayContaining(["dist/cli.js", "dist/variants-skill.md"]));
    const shipped = await readFile(new URL("../dist/variants-skill.md", import.meta.url), "utf8");
    expect(shipped).toBe(
      await readFile(new URL("../../../skills/variants/SKILL.md", import.meta.url), "utf8"),
    );
    expect(await readFile(new URL("../dist/cli.js", import.meta.url), "utf8")).toContain(
      '"./variants-skill.md"',
    );
  });
});
