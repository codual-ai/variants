import { type AppLaunch, crashLine, type LaunchOutcome, launchOutcome, redacted } from "@codual/replay/crash";

// The simulator can take half a minute to write a crash report; past this the crash is said by its signal alone.
const REPORT_WAIT_MS = 15_000;

type Crashed = Extract<LaunchOutcome, { kind: "crashed" }>;

/**
 * The error a preview fails with when the app ended because it crashed, in one line: where the user's code crashed,
 * from the crash report, or else the signal it died of. Undefined when the simulator's log names no crash.
 */
export async function crashError(launch: AppLaunch, check = launchOutcome): Promise<Error | undefined> {
  const outcome = await check(launch, { reportWaitMs: REPORT_WAIT_MS });
  if (outcome.kind !== "crashed") return undefined;
  return new Error(redacted(sayCrash(outcome)));
}

const sayCrash = ({ signal, report }: Crashed) =>
  report.kind === "found" ? crashLine(report.summary) : `The app crashed: ${signal}.`;
