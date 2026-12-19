#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { defaultCacheDir } from "./cache.js";
import { cleanIos } from "./clean.js";
import { cleanCompose } from "./compose/clean.js";
import { COMPOSE_DEFAULT_DEVICE, createComposeRenderer } from "./compose/renderer.js";
import { appearanceSchema, parseJob, type RenderResult } from "./job.js";
import { readFolder, readVariants } from "./read-folder.js";
import { createReactNativeRenderer } from "./rn/renderer.js";
import { saveResult } from "./save-result.js";
import { DEFAULT_DEVICE } from "./simulator-host.js";
import { createSwiftUIRenderer } from "./swiftui/renderer.js";

const HELP = `Renders variants of a screen: React Native and SwiftUI on Codual's own iOS simulator, SwiftUI inside your app, and
Jetpack Compose on the JVM.

Usage:
  variants-render rn --entry <file> --files <dir> --variants <dir> --out <dir> [options]
  variants-render swiftui --app <dir> --entry <file> --files <dir> --variants <dir> --out <dir> [options]
  variants-render compose --entry <file> --files <dir> --variants <dir> --out <dir> [options]
  variants-render clean

Options:
  --entry <file>        The screen's file, relative to --files.
  --files <dir>         The screen and the design-system files it needs.
  --app <dir>           swiftui: your app's folder, which Codual builds. The other paths are as they are in it.
  --variants <dir>      One subfolder per variant, holding the files it changes.
  --out <dir>           Where to write <variant>.png.
  --component <name>    The export to render (default: the default export; for compose, the file's @Preview;
                        for swiftui, the view type named after the entry file).
  --device <type>       rn, swiftui: simulator device type (default: ${DEFAULT_DEVICE}).
                        compose: Robolectric qualifiers (default: ${COMPOSE_DEFAULT_DEVICE}).
  --appearance <mode>   light or dark (default: light).
  --alias <prefix=dir>  rn: an import alias, such as @/=src/. Repeatable.
  --json                Print the results as JSON.

clean deletes Codual's simulators, render harnesses, app builds and Gradle from ${defaultCacheDir()}.

Examples:
  variants-render rn --entry screens/Paywall.tsx --files ./screen --variants ./variants --out ./renders
  variants-render swiftui --app . --entry Screens/Paywall.swift --files ./screen --variants ./variants --out ./renders
  variants-render compose --entry ui/PaywallScreen.kt --files ./screen --variants ./variants --out ./renders`;

const RENDERERS = {
  rn: {
    defaultDevice: DEFAULT_DEVICE,
    create: (device: string) => createReactNativeRenderer({ device }),
  },
  swiftui: {
    defaultDevice: DEFAULT_DEVICE,
    create: (device: string) => createSwiftUIRenderer({ device }),
  },
  compose: {
    defaultDevice: COMPOSE_DEFAULT_DEVICE,
    create: () => createComposeRenderer(),
  },
} as const;

const ALIAS = /^([^=]+)=(.*)$/;
// The shell's convention: 128 plus the signal's number.
const EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const;

const renderFlagsSchema = z.object({
  entry: z.string({ error: "--entry is required." }),
  files: z.string({ error: "--files is required." }),
  variants: z.string({ error: "--variants is required." }),
  out: z.string({ error: "--out is required." }),
  app: z.string().optional(),
  component: z.string().optional(),
  device: z.string().optional(),
  appearance: appearanceSchema.default("light"),
  alias: z.array(z.string().regex(ALIAS, "Write --alias as prefix=folder, such as @/=src/.")).default([]),
  json: z.boolean().default(false),
  help: z.boolean().optional(),
});

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h") {
    console.log(HELP);
    return command === undefined ? 1 : 0;
  }
  if (command === "clean") {
    if (rest.length > 0) {
      console.log(HELP);
      return rest.every((arg) => arg === "--help" || arg === "-h") ? 0 : 1;
    }
    const { simulators } = await cleanIos(defaultCacheDir());
    await cleanCompose(defaultCacheDir());
    console.log(`Removed ${simulators} simulator(s) and the render cache.`);
    return 0;
  }
  if (command !== "rn" && command !== "swiftui" && command !== "compose") {
    throw new Error(`Unknown command "${command}". Run variants-render --help.`);
  }
  return renderCommand(RENDERERS[command], rest);
}

async function renderCommand(
  platform: (typeof RENDERERS)[keyof typeof RENDERERS],
  args: string[],
): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      entry: { type: "string" },
      files: { type: "string" },
      variants: { type: "string" },
      out: { type: "string" },
      app: { type: "string" },
      component: { type: "string" },
      device: { type: "string" },
      appearance: { type: "string" },
      alias: { type: "string", multiple: true },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help === true) {
    console.log(HELP);
    return 0;
  }
  const flags = renderFlagsSchema.parse(values);
  const screen = await readFolder(flags.files);
  const variants = await readVariants(flags.variants);
  for (const rel of [...screen.skipped, ...variants.flatMap((variant) => variant.skipped)]) {
    console.error(`Left out ${rel}: it is a symlink, a binary file or larger than 1 MB.`);
  }
  const device = flags.device ?? platform.defaultDevice;
  const aliases = Object.fromEntries(flags.alias.map((alias) => ALIAS.exec(alias)?.slice(1, 3) ?? []));
  // Checked before the host starts, which can take minutes the first time.
  const job = parseJob({
    entry: flags.entry,
    ...(flags.component === undefined ? {} : { component: flags.component }),
    files: screen.files,
    // A new revision each run, so the app is built as it is then.
    ...(flags.app !== undefined && { app: { root: path.resolve(flags.app), revision: randomUUID() } }),
    aliases,
    variants: variants.map(({ id, files }) => ({ id, files })),
    device,
    appearance: flags.appearance,
  });
  await mkdir(flags.out, { recursive: true });
  const renderer = platform.create(device);
  // Ctrl-C or a kill stops the host too, even mid-start: Metro, an Xcode build and the Gradle daemon run on
  // their own, and the simulator would otherwise stay booted.
  let stoppedBy: keyof typeof EXIT_CODES | undefined;
  const stopOn = (signal: keyof typeof EXIT_CODES) => () => {
    stoppedBy = signal;
    void renderer.stop().finally(() => process.exit(EXIT_CODES[signal]));
  };
  const handlers = { SIGINT: stopOn("SIGINT"), SIGTERM: stopOn("SIGTERM") };
  for (const [signal, handler] of Object.entries(handlers)) process.once(signal, handler);
  try {
    await renderer.start();
    const results: RenderResult[] = [];
    for await (const result of renderer.render(job)) {
      const file = await saveResult(result, flags.out);
      results.push(result);
      if (!flags.json) console.log(line(result, file));
    }
    if (flags.json)
      console.log(
        JSON.stringify(
          results.map((result) => summary(result, flags.out)),
          null,
          2,
        ),
      );
    return results.every((result) => "png" in result) ? 0 : 1;
  } catch (error) {
    // The start or render broke because it was being stopped; that's the outcome asked for, not an error.
    if (stoppedBy !== undefined) return EXIT_CODES[stoppedBy];
    throw error;
  } finally {
    for (const [signal, handler] of Object.entries(handlers)) process.off(signal, handler);
    await renderer.stop();
  }
}

const line = (result: RenderResult, file: string) =>
  "png" in result
    ? `${result.variantId}  ${(result.durationMs / 1000).toFixed(1)} s  ${file}`
    : `${result.variantId}  failed: ${result.error}`;

const summary = (result: RenderResult, out: string) =>
  "png" in result
    ? {
        variantId: result.variantId,
        durationMs: result.durationMs,
        file: path.join(out, `${result.variantId}.png`),
      }
    : result;

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof z.ZodError) console.error(error.issues.map((issue) => issue.message).join(" "));
    else console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
