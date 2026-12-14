import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const run = promisify(execFile);
const APP = fileURLToPath(new URL("../", import.meta.url));
const PACKAGES = new URL("../../../packages/", import.meta.url);
// The packages bundled into the CLI. `react` isn't one: the page's build and the panel's entry each bundle it, with
// the packages it uses.
const BUNDLED = ["core", "fingerprint", "mcp", "render", "runner"];
const RENDER_HARNESS = new URL("render/harness/", PACKAGES);
// What the bundled CLI reads from beside it, besides the render harness: the page and both skills; then the entries
// for other programs, with their types.
const SHIPPED = [
  "dist/cli.js",
  "dist/client/index.html",
  "dist/open-skill.md",
  "dist/variants-skill.md",
  "dist/connect.js",
  "dist/connect.d.ts",
  "dist/react/index.js",
  "dist/react/index.d.ts",
  "dist/react/styles.css",
];
/** What the panel imports from its host: React, and zod, which installing the command installs. */
const PANEL_IMPORTS = ["react", "react-dom", "react/jsx-runtime", "zod"];
const packedSchema = z.array(z.object({ files: z.array(z.object({ path: z.string() })) })).length(1);
const dependenciesSchema = z.object({ dependencies: z.record(z.string(), z.string()).default({}) });

/** Every file of the render harness, as the package ships it. */
async function harnessFiles(): Promise<string[]> {
  const entries = await readdir(RENDER_HARNESS, { recursive: true, withFileTypes: true });
  const harness = fileURLToPath(RENDER_HARNESS);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.posix.join("harness", path.relative(harness, path.join(entry.parentPath, entry.name))),
    );
}

const readDependencies = async (folder: URL) =>
  dependenciesSchema.parse(JSON.parse(await readFile(new URL("package.json", folder), "utf8"))).dependencies;

describe("the published package", () => {
  it("ships the bundled CLI with the skill and the render harness beside it, which it reads from there", {
    timeout: 180_000,
  }, async () => {
    await run("pnpm", ["run", "build"], { cwd: APP });
    const { stdout } = await run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: APP });
    const files = packedSchema.parse(JSON.parse(stdout))[0]?.files.map((file) => file.path);
    expect(files).toEqual(expect.arrayContaining([...SHIPPED, ...(await harnessFiles())]));
    const shipped = await readFile(new URL("../dist/variants-skill.md", import.meta.url), "utf8");
    expect(shipped).toBe(
      await readFile(new URL("../../../skills/variants/SKILL.md", import.meta.url), "utf8"),
    );
    expect(await readFile(new URL("../dist/cli.js", import.meta.url), "utf8")).toContain(
      '"./variants-skill.md"',
    );
    const panel = await readFile(new URL("../dist/react/index.js", import.meta.url), "utf8");
    const imported = new Set(Array.from(panel.matchAll(/^import .* from "([^"]+)";$/gm), ([, name]) => name));
    expect([...imported].sort()).toEqual(PANEL_IMPORTS);
  });

  it("installs each package the bundle leaves out at the version Codual's own packages use", async () => {
    const installed = await readDependencies(new URL("../", import.meta.url));
    for (const folder of BUNDLED) {
      const dependencies = await readDependencies(new URL(`${folder}/`, PACKAGES));
      const outside = Object.entries(dependencies).filter(([, version]) => !version.startsWith("workspace:"));
      for (const [name, version] of outside) expect({ [name]: installed[name] }).toEqual({ [name]: version });
    }
  });
});
