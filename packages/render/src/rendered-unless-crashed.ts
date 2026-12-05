import type { AppLaunch } from "@codual/replay/crash";
import { type AppCrash, crashError } from "./app-crash.js";
import { lastPrintedLines } from "./app-output.js";
import { waitForExit } from "./process-exit.js";
import type { ReportedElement } from "./screen-elements.js";
import type { Expectation } from "./signal-server.js";

/** The launch of the app drawing the screen, until its process ends, and the file it prints to. */
export interface RunningApp extends Omit<AppLaunch, "exitedAt"> {
  output: string;
}

/** How the app's end is noticed and read. */
export interface CrashWatch {
  waitForExit(pid: number, signal: AbortSignal): Promise<number>;
  lastPrintedLines(file: string): Promise<string[]>;
  crashError(launch: AppLaunch, lastLines: readonly string[]): Promise<AppCrash | undefined>;
}

const WATCH: CrashWatch = {
  waitForExit,
  lastPrintedLines,
  crashError: (launch, lines) => crashError(launch, lines),
};

/** What goes with a crash in place of the app's last lines when they couldn't be read, so the crash is still told. */
const unreadOutput = (error: unknown) => [
  `Codual couldn't read what the app printed: ${error instanceof Error ? error.message : String(error)}`,
];

type FirstEnd = { kind: "rendered"; elements: ReportedElement[] } | { kind: "exited"; at: number };

/**
 * What the app reported for this render, unless its process ends first and the simulator's log says it crashed:
 * then the crash, as soon as it is read, instead of a wait that times out. An app that ended for another reason
 * waits as before, so a slow simulator is still tried again.
 */
export async function renderedUnlessCrashed(
  expectation: Expectation,
  app: RunningApp,
  watch = WATCH,
): Promise<ReportedElement[]> {
  const stopWatching = new AbortController();
  try {
    const first = await Promise.race<FirstEnd>([
      expectation.rendered.then((elements) => ({ kind: "rendered", elements })),
      watch.waitForExit(app.pid, stopWatching.signal).then((at) => ({ kind: "exited", at })),
    ]);
    if (first.kind === "rendered") return first.elements;
    // Read only once the app has ended, so a preview that draws never waits on its output.
    const { output, ...launched } = app;
    const lines = await watch.lastPrintedLines(output).catch(unreadOutput);
    const crash = await watch.crashError({ ...launched, exitedAt: first.at }, lines);
    if (crash === undefined) return await expectation.rendered;
    expectation.cancel();
    throw crash;
  } finally {
    stopWatching.abort();
  }
}
