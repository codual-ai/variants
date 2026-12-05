import {
  type AppLaunch,
  crashLine,
  crashSummary,
  type LaunchOutcome,
  launchOutcome,
  redacted,
} from "@codual/replay/crash";

// The simulator can take half a minute to write a crash report; past this the crash is said by its signal alone.
const REPORT_WAIT_MS = 15_000;

type Crashed = Extract<LaunchOutcome, { kind: "crashed" }>;

/**
 * A preview that failed because the app crashed: its message is the crash in one line, for people; `detail` is the
 * whole crash report's summary (its frames and why the app died), for the agent that fixes it. Both name no home
 * folder.
 */
export class AppCrash extends Error {
  constructor(
    line: string,
    readonly detail: string,
  ) {
    super(line);
  }
}

/**
 * The error a preview fails with when the app ended because it crashed: where the user's code crashed, from the crash
 * report, or else the signal it died of, with `lastLines`, what it printed last, in its detail. Undefined when the
 * simulator's log names no crash.
 */
export async function crashError(
  launch: AppLaunch,
  lastLines: readonly string[] = [],
  check = launchOutcome,
): Promise<AppCrash | undefined> {
  const outcome = await check(launch, { reportWaitMs: REPORT_WAIT_MS });
  if (outcome.kind !== "crashed") return undefined;
  const line = redacted(sayCrash(outcome));
  return new AppCrash(line, crashSummary(outcome, { lastLines }) ?? line);
}

const sayCrash = ({ signal, report }: Crashed) =>
  report.kind === "found" ? crashLine(report.summary) : `The app crashed: ${signal}.`;
