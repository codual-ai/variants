import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach } from "vitest";
import { tempDir } from "./temp.js";

const ORIGINAL_PATH = process.env.PATH;

afterEach(() => {
  process.env.PATH = ORIGINAL_PATH;
});

// A stand-in for `xcodebuild` that "compiles" each variant module the way Swift would report it: a missing
// module, a call to a type no file declares, a call missing the argument a type needs, or a file containing
// BROKEN is an error with its full path.
const XCODEBUILD = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const dir = path.dirname(process.argv[1]);
const state = JSON.parse(fs.readFileSync(path.join(dir, "state.json"), "utf8"));
fs.appendFileSync(path.join(dir, "builds.log"), JSON.stringify(process.argv.slice(2)) + "\\n");
if (state.harnessError) {
  process.stderr.write("xcodebuild: error: Could not resolve package dependencies:\\n");
  process.exit(74);
}
const SWIFTUI = ["AnyView", "EmptyView", "Spacer", "Capsule"];
const sources = path.join(process.cwd(), "Variants", "Sources");
const errors = [];
const walk = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]);
for (const module of fs.readdirSync(sources).filter((name) => name.startsWith("VariantsVariant"))) {
  const files = walk(path.join(sources, module)).map((file) => [file, fs.readFileSync(file, "utf8")]);
  const declared = new Set(files.flatMap(([, text]) => [...text.matchAll(/^\\s*struct (\\w+)/gm)].map((m) => m[1])));
  // A struct whose first line is a stored property with no default needs an argument.
  const needs = new Map(files.flatMap(([, text]) =>
    [...text.matchAll(/^\\s*struct (\\w+)[^{\\n]*\\{\\n\\s*(?:let|var) (\\w+): \\w+\\n/gm)].map((m) => [m[1], m[2]])));
  for (const [file, text] of files) {
    text.split("\\n").forEach((line, row) => {
      const at = file + ":" + (row + 1) + ":5: error: ";
      const imported = /^import (\\w+)/.exec(line);
      if (imported && !["SwiftUI", "Foundation", "UIKit"].includes(imported[1]) &&
          !fs.existsSync(path.join(process.cwd(), "Variants", "Stubs", imported[1]))) {
        errors.push(at + "no such module '" + imported[1] + "'");
      }
      for (const call of line.matchAll(/\\b([A-Z]\\w*)\\(\\)/g)) {
        if (!declared.has(call[1]) && !SWIFTUI.includes(call[1])) errors.push(at + "cannot find '" + call[1] + "' in scope");
        else if (needs.has(call[1])) errors.push(at + "missing argument for parameter '" + needs.get(call[1]) + "' in call");
      }
      if (line.includes("BROKEN")) errors.push(at + "expected expression");
    });
  }
}
if (errors.length > 0) {
  // Swift prints each error once for the file and once in the build summary.
  process.stdout.write([...errors, ...errors, "** BUILD FAILED **"].join("\\n") + "\\n");
  process.exit(65);
}
`;

export interface FakeBuildOptions {
  /** Fail every build outside the variants, as a broken package would. */
  harnessError?: boolean;
}

/** Puts a fake `xcodebuild` first on the PATH. */
export async function fakeXcodebuild(options: FakeBuildOptions = {}) {
  const bin = await tempDir();
  await writeFile(
    path.join(bin, "state.json"),
    JSON.stringify({ harnessError: options.harnessError ?? false }),
  );
  await writeFile(path.join(bin, "xcodebuild"), XCODEBUILD);
  await chmod(path.join(bin, "xcodebuild"), 0o755);
  process.env.PATH = `${bin}${path.delimiter}${ORIGINAL_PATH}`;
  return {
    async builds(): Promise<string[][]> {
      const log = await readFile(path.join(bin, "builds.log"), "utf8").catch(() => "");
      return log
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    },
  };
}
