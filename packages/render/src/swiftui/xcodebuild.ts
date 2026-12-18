import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
// A large app's first build.
const BUILD_TIMEOUT_MS = 10 * 60_000;
/** For what only reads a project or compiles a few files. */
export const TOOL_TIMEOUT_MS = 5 * 60_000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_MESSAGE_CHARS = 2_000;

/** A tool ran out of time, which says nothing about the code, so trying again may work. */
export class TookTooLong extends Error {
  constructor(tool: string, limitMs: number) {
    super(`${tool} didn't finish within ${limitMs / 60_000} minutes.`);
  }
}

// `execFile` ends a tool itself only when its time is up, or when its signal aborts, which is checked first.
const wasTimedOut = (error: unknown) => error instanceof Error && "killed" in error && error.killed === true;

export type BuildOutcome = { ok: true } | { ok: false; output: string };

export const PROCESSOR = process.arch === "arm64" ? "arm64" : "x86_64";

/** Debug for the simulator, for this Mac's processor only. */
export const SIMULATOR_BUILD = [
  ...["-configuration", "Debug", "-destination", "generic/platform=iOS Simulator"],
  `ARCHS=${PROCESSOR}`,
];

/** Runs `xcodebuild build` in `folder`, and gives what Xcode said if it failed. Aborting `signal` stops it. */
export async function xcodebuild(
  folder: string,
  buildArguments: readonly string[],
  signal: AbortSignal,
): Promise<BuildOutcome> {
  try {
    await run("xcodebuild", ["build", ...buildArguments, "-quiet"], {
      cwd: folder,
      maxBuffer: MAX_OUTPUT_BYTES,
      timeout: BUILD_TIMEOUT_MS,
      signal,
    });
    return { ok: true };
  } catch (error) {
    if (signal.aborted) throw error;
    if (wasTimedOut(error)) throw new TookTooLong("xcodebuild", BUILD_TIMEOUT_MS);
    return { ok: false, output: printedBy(error) };
  }
}

/** What `tool` prints to stdout, run in `folder`; rejects with what it said when it fails. */
export async function runTool(
  tool: string,
  toolArguments: readonly string[],
  folder: string,
  signal: AbortSignal,
): Promise<string> {
  const options = { cwd: folder, maxBuffer: MAX_OUTPUT_BYTES, timeout: TOOL_TIMEOUT_MS, signal };
  try {
    return (await run(tool, toolArguments, options)).stdout;
  } catch (error) {
    signal.throwIfAborted();
    throw wasTimedOut(error) ? new TookTooLong(tool, TOOL_TIMEOUT_MS) : error;
  }
}

/** What a tool that failed printed. */
export const printedBy = (error: unknown): string =>
  ["stdout", "stderr"]
    .map((key) => (error instanceof Error && key in error ? String(Reflect.get(error, key)) : ""))
    .join("\n");

export const DIAGNOSTIC = /^(.+?):(\d+):(\d+): error: (.+)$/;
const OTHER_ERROR = /^(?:xcodebuild: )?error: (.+)$/;

/** Error lines as one message, kept short enough to show. */
export const errorMessage = (lines: readonly string[]) => lines.join("\n").slice(0, MAX_MESSAGE_CHARS);

/** Why a build failed: the errors it named, each once, or else the end of what it printed. */
export function buildFailure(output: string): string {
  const lines = new Set(output.split("\n").map((line) => line.trim()));
  const errors = [...lines].flatMap((line) =>
    DIAGNOSTIC.test(line) ? [line] : (OTHER_ERROR.exec(line)?.[1] ?? []),
  );
  return errors.length > 0 ? errorMessage(errors) : output.trim().slice(-MAX_MESSAGE_CHARS);
}
