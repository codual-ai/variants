import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { PACKAGE_FOLDER } from "./generated.js";

const run = promisify(execFile);
export const PROJECT = "VarianceHost.xcodeproj";
const SCHEME = "VarianceHost";
const DERIVED_DATA = "DerivedData";
// The first build compiles SwiftUI's module cache from scratch.
const BUILD_TIMEOUT_MS = 10 * 60_000;
const MAX_MESSAGE_CHARS = 2_000;

export const appPath = (root: string) =>
  path.join(root, DERIVED_DATA, "Build", "Products", "Debug-iphonesimulator", "VarianceHost.app");

export type BuildOutcome = { ok: true } | { ok: false; output: string };

/**
 * Builds the host app for the simulator, incrementally, with the harness's own DerivedData, so other Xcode
 * builds on the Mac don't affect it. Aborting `signal` stops the build.
 */
export async function xcodebuild(root: string, signal: AbortSignal): Promise<BuildOutcome> {
  const arch = process.arch === "arm64" ? "arm64" : "x86_64";
  try {
    await run(
      "xcodebuild",
      [
        "build",
        ...["-project", PROJECT, "-scheme", SCHEME, "-configuration", "Debug"],
        ...["-destination", "generic/platform=iOS Simulator", "-derivedDataPath", DERIVED_DATA],
        `ARCHS=${arch}`,
        "-quiet",
      ],
      { cwd: root, maxBuffer: 64 * 1024 * 1024, timeout: BUILD_TIMEOUT_MS, signal },
    );
    return { ok: true };
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof Error && "killed" in error && error.killed === true) {
      throw new Error(`xcodebuild didn't finish within ${BUILD_TIMEOUT_MS / 60_000} minutes.`);
    }
    const streams = ["stdout", "stderr"].map((key) =>
      error instanceof Error && key in error ? String(Reflect.get(error, key)) : "",
    );
    return { ok: false, output: streams.join("\n") };
  }
}

/** Compile errors, by the variant module they are in, with the paths the job uses. */
export interface BuildErrors {
  /** Variant module index to `file:line:column: message` lines. */
  byModule: Map<number, string[]>;
  /** Errors outside any variant module, such as a broken package. */
  other: string[];
}

const DIAGNOSTIC = /^(.+?):(\d+):(\d+): error: (.+)$/;
const OTHER_ERROR = /^(?:xcodebuild: )?error: (.+)$/;
const IN_VARIANT = new RegExp(`/${PACKAGE_FOLDER}/Sources/VarianceVariant(\\d+)/(.+)$`);

export function parseBuildErrors(output: string): BuildErrors {
  const errors: BuildErrors = { byModule: new Map(), other: [] };
  const seen = new Set<string>();
  for (const line of output.split("\n").map((text) => text.trim())) {
    if (seen.has(line)) continue;
    seen.add(line);
    const diagnostic = DIAGNOSTIC.exec(line);
    const inVariant = diagnostic === null ? null : IN_VARIANT.exec(diagnostic[1] ?? "");
    if (diagnostic !== null && inVariant !== null) {
      const [, , row, column, message] = diagnostic;
      const index = Number(inVariant[1]);
      const list = errors.byModule.get(index) ?? [];
      list.push(`${inVariant[2]}:${row}:${column}: ${message}`);
      errors.byModule.set(index, list);
    } else if (diagnostic !== null) {
      errors.other.push(line);
    } else {
      const other = OTHER_ERROR.exec(line);
      if (other !== null) errors.other.push(other[1] ?? line);
    }
  }
  return errors;
}

/** Error lines as one message, kept short enough to show. */
export const errorMessage = (lines: readonly string[]) => lines.join("\n").slice(0, MAX_MESSAGE_CHARS);
