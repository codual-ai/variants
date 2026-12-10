import type { AppLaunch } from "@codual/replay/crash";
import { type AppActivity, type AppCrash, crashError } from "./app-crash.js";
import type { AppNetwork } from "./app-network.js";
import { lastPrintedLines } from "./app-output.js";
import { waitForExit } from "./process-exit.js";
import type { ReportedElement } from "./screen-elements.js";
import type { Expectation } from "./signal-server.js";

/** The launch of the app drawing the screen, until its process ends, the file it prints to, and its requests. */
export interface RunningApp extends Omit<AppLaunch, "exitedAt"> {
  output: string;
  network: AppNetwork;
}

/** How the app's end is noticed and read. */
export interface CrashWatch {
  waitForExit(pid: number, signal: AbortSignal): Promise<number>;
  lastPrintedLines(file: string): Promise<string[]>;
  crashError(launch: AppLaunch, activity: AppActivity): Promise<AppCrash | undefined>;
}

const WATCH: CrashWatch = {
  waitForExit,
  lastPrintedLines,
  crashError: (launch, activity) => crashError(launch, activity),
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
    // Read only once the app has ended, so a preview that draws never waits on them.
    const { output, network, ...launched } = app;
    const [lastLines, requests] = await Promise.all([
      watch.lastPrintedLines(output).catch(unreadOutput),
      network.stop(),
    ]);
    const crash = await watch.crashError({ ...launched, exitedAt: first.at }, { lastLines, requests });
    if (crash === undefined) return await expectation.rendered;
    expectation.cancel();
    throw crash;
  } finally {
    stopWatching.abort();
  }
}
