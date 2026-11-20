import type { RenderJob } from "../job.js";
import { stubFileName } from "./stubs.js";

// The harness app imports these from its `generated/` folder; the host rewrites them.
export const SIGNAL_MODULE = "signal.js";
export const ENTRY_MODULE = "entry.js";
export const ROUTES_FILE = "routes.json";

/** Which render the app is showing and where it reports. Written last, so it arrives with the files. */
export function signalModule(renderId: string, signalUrl: string): string {
  return `export const RENDER_ID = ${JSON.stringify(renderId)};\nexport const SIGNAL_URL = ${JSON.stringify(signalUrl)};\n`;
}

/** Imports the job's screen component, failing with a clear message if the entry doesn't export it. */
export function entryModule(entry: string, component: string): string {
  const source = JSON.stringify(`../screen/${entry}`);
  const name = JSON.stringify(component);
  const missing = JSON.stringify(`${entry} has no export named ${component}.`);
  return [
    `import { createElement } from "react";`,
    `import * as screen from ${source};`,
    "",
    "export function Screen() {",
    `  const Component = screen[${name}];`,
    `  if (typeof Component !== "function" && typeof Component !== "object") throw new Error(${missing});`,
    "  return createElement(Component);",
    "}",
    "",
  ].join("\n");
}

/** Shown while the host warms up, before any job. */
export const EMPTY_ENTRY = `export function Screen() {\n  return null;\n}\n`;

/** Aliases and stubbed packages (specifier to stub file), read by the harness's Metro resolver. */
export function routesFile(aliases: RenderJob["aliases"], packages: Iterable<string>): string {
  const stubs = Object.fromEntries([...packages].map((specifier) => [specifier, stubFileName(specifier)]));
  return `${JSON.stringify({ aliases, packages: stubs }, null, 2)}\n`;
}
