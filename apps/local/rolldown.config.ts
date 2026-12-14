import { cpSync, readFileSync, rmSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { defineConfig, type Plugin, type RolldownOptions } from "rolldown";
import { dts } from "rolldown-plugin-dts";
import { z } from "zod";

/**
 * Bundles the `variants` command into one file, so `@codual/variants` is the only package to publish, and
 * `@codual/variants/connect`, for programs that use a running workspace, and `@codual/variants/react`, the panel for
 * React hosts, into files of their own with their types. The panel brings its UI packages inside it, so installing
 * the command doesn't install them; React stays the host's. Codual's own
 * workspace packages go into the bundle, read from their source; the packages in `dependencies` stay outside it,
 * installed by npm next to it.
 */

const WORKSPACE_PACKAGE = /^@codual\/variants-[a-z]+(?:\/|$)/;
const SOURCE_CONDITION = "@codual/variants-source";
const RENDER_HARNESS = "../../packages/render/harness";
const PANEL_STYLES = "../../packages/react/src/styles.css";
/** React, which the panel leaves to its host, since there must be one copy of it. */
const HOST_REACT = /^react(-dom)?(\/|$)/;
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

/** Bundles an entry's types with those of Codual's own packages, read from their builds, which `build` makes first. */
const bundledTypes = (tsconfig: string) => dts({ tsconfig });

/** Copies the panel's stylesheet beside it, where its `@source "."` points Tailwind at the panel's classes. */
function copyPanelStyles(): Plugin {
  return {
    name: "copy-panel-styles",
    writeBundle() {
      cpSync(PANEL_STYLES, "dist/react/styles.css");
    },
  };
}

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
    plugins: [bundledTypes("tsconfig.json")],
    output: { dir: "dist", format: "esm" },
  },
  {
    ...shared,
    platform: "browser",
    // A browser's conditions, so packages give their ES modules, whose unused parts the bundle leaves out.
    resolve: { conditionNames: [SOURCE_CONDITION, "browser", "import", "module", "default"] },
    input: { index: "src/react.ts" },
    // Packages the command installs anyway, such as zod, stay outside too.
    external: (id) => HOST_REACT.test(id) || isInstalled(id),
    // Bundling drops each module's "use client"; the bundle says it once, at its top.
    onLog: (level, log, handle) => {
      if (log.code !== "MODULE_LEVEL_DIRECTIVE") handle(level, log);
    },
    // The browser's config, with JSX and the DOM.
    plugins: [bundledTypes("tsconfig.client.json"), copyPanelStyles()],
    output: { dir: "dist/react", format: "esm", banner: '"use client";' },
  },
]);
