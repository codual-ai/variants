import { cpSync, readFileSync, rmSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { defineConfig, type Plugin, type RolldownOptions } from "rolldown";
import { dts } from "rolldown-plugin-dts";
import { z } from "zod";

/**
 * Bundles the `variants` command into one file, so `@codual/variants` is the only package to publish, and
 * `@codual/variants/connect`, for programs that use a running workspace, into another with its types. Codual's own
 * workspace packages go into the bundle, read from their source; the packages in `dependencies` stay outside it,
 * installed by npm next to it.
 */

const WORKSPACE_PACKAGE = /^@codual\/variants-[a-z]+(?:\/|$)/;
const SOURCE_CONDITION = "@codual/variants-source";
const RENDER_HARNESS = "../../packages/render/harness";
const SKILLS = {
  "open-skill.md": "../../skills/open/SKILL.md",
  "variants-skill.md": "../../skills/variants/SKILL.md",
};

const dependenciesSchema = z.object({ dependencies: z.record(z.string(), z.string()) });
const { dependencies } = dependenciesSchema.parse(JSON.parse(readFileSync("package.json", "utf8")));
const installed = Object.keys(dependencies);

const isBuiltin = (id: string) => id.startsWith("node:") || builtinModules.includes(id);
const isInstalled = (id: string) => installed.some((name) => id === name || id.startsWith(`${name}/`));
const isPath = (id: string) => id.startsWith(".") || id.startsWith("\0") || path.isAbsolute(id);

/**
 * Whether an import stays outside the bundle. A package that is neither Codual's own nor in `dependencies` stops the
 * build: bundled, it would ship a copy npm can't update; left out, npm wouldn't install it.
 */
function isExternal(id: string): boolean {
  if (isPath(id) || WORKSPACE_PACKAGE.test(id)) return false;
  if (isBuiltin(id) || isInstalled(id)) return true;
  throw new Error(`${id} is imported, but it isn't in the dependencies of @codual/variants. Add it there.`);
}

/** Copies what the command reads from beside it at run time: the skills it installs and the render harness. */
function copyRunTimeFiles(): Plugin {
  return {
    name: "copy-run-time-files",
    writeBundle() {
      for (const [name, source] of Object.entries(SKILLS)) cpSync(source, path.join("dist", name));
      rmSync("harness", { recursive: true, force: true });
      cpSync(RENDER_HARNESS, "harness", { recursive: true });
    },
  };
}

const shared = {
  platform: "node",
  resolve: { conditionNames: [SOURCE_CONDITION, "import", "node", "default"] },
  external: isExternal,
} satisfies RolldownOptions;

export default defineConfig([
  {
    ...shared,
    input: "src/cli.ts",
    plugins: [copyRunTimeFiles()],
    output: { dir: "dist", format: "esm", codeSplitting: false, cleanDir: true },
  },
  {
    ...shared,
    input: "src/connect.ts",
    plugins: [
      // Eager, so the types of Codual's own packages come from their source even before they're built.
      dts({ tsconfig: "tsconfig.json", tsc: { eager: true } }),
    ],
    output: { dir: "dist", format: "esm" },
  },
]);
