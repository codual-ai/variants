import type { AppLaunch } from "@codual/replay/crash";
import { type AppCrash, crashError } from "./app-crash.js";
import { waitForExit } from "./process-exit.js";
import type { ReportedElement } from "./screen-elements.js";
import type { Expectation } from "./signal-server.js";

/** The launch of the app drawing the screen, until its process ends. */
export type RunningApp = Omit<AppLaunch, "exitedAt">;

/** How the app's end is noticed and read. */
export interface CrashWatch {
  waitForExit(pid: number, signal: AbortSignal): Promise<number>;
  crashError(launch: AppLaunch): Promise<AppCrash | undefined>;
}

const WATCH: CrashWatch = { waitForExit, crashError: (launch) => crashError(launch) };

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
    const crash = await watch.crashError({ ...app, exitedAt: first.at });
    if (crash === undefined) return await expectation.rendered;
    expectation.cancel();
    throw crash;
  } finally {
    stopWatching.abort();
  }
}
