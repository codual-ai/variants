import {
  type AppLaunch,
  crashLine,
  crashSummary,
  type LaunchOutcome,
  lastSystemLogLines,
  launchOutcome,
  type NetworkEntry,
  redacted,
} from "@codual/replay/crash";

// The simulator can take half a minute to write a crash report; past this the crash is said by its signal alone.
const REPORT_WAIT_MS = 15_000;

/** How every crash's line starts. */
const CRASHED = /^The app crashed/;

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

/** The crash said as the app's own, when it crashed before it was sent a design; any other error as it is. */
export const crashedAtLaunch = (error: unknown) =>
  error instanceof AppCrash
    ? new AppCrash(error.message.replace(CRASHED, "The app crashed as it started"), error.detail)
    : error;

/** How a crash is read: whether the app crashed, and what it wrote to the system log before it ended. */
interface CrashReads {
  outcome: (launch: AppLaunch, options: { reportWaitMs: number }) => Promise<LaunchOutcome>;
  systemLines: (launch: AppLaunch) => Promise<string[]>;
}

const READS: CrashReads = { outcome: launchOutcome, systemLines: lastSystemLogLines };

/** What Codual saw of the app before it ended. */
export interface AppActivity {
  /** What the app printed last, oldest first. */
  lastLines?: readonly string[];
  /** The requests the app made, oldest first. */
  requests?: readonly NetworkEntry[];
}

/**
 * The error a preview fails with when the app ended because it crashed: where the user's code crashed, from the crash
 * report, or else the signal it died of. Its detail adds the app's last requests and what servers sent back, then
 * what it wrote to the system log (`Logger`, `os_log`, `NSLog`) and didn't also print, then what it printed last.
 * Undefined when the simulator's log names no crash; the system log is read only for a crash.
 */
export async function crashError(
  launch: AppLaunch,
  { lastLines = [], requests = [] }: AppActivity = {},
  reads = READS,
): Promise<AppCrash | undefined> {
  const outcome = await reads.outcome(launch, { reportWaitMs: REPORT_WAIT_MS });
  if (outcome.kind !== "crashed") return undefined;
  const line = redacted(sayCrash(outcome));
  const allLines = withSystemLines(lastLines, await reads.systemLines(launch));
  return new AppCrash(line, crashSummary(outcome, { lastLines: allLines, networkCalls: requests }) ?? line);
}

/**
 * The system log's lines, then the printed ones, leaving out a line the app also printed (`NSLog` writes to both).
 * Printed lines go last because a summary too long keeps its end, and they are what the agent always had.
 */
function withSystemLines(printed: readonly string[], system: readonly string[]): string[] {
  // System lines come with home folders hidden, so printed ones are compared the same way.
  const shown = printed.map((line) => redacted(line));
  return [
    ...system.filter((line) => !shown.some((printedLine) => isSameLine(line, printedLine))),
    ...printed,
  ];
}

// The system log's long lines come cut short, ending with this mark.
const CUT_MARK = "…";

/** The same line, or a long printed line the system log's copy is the cut-short start of. */
const isSameLine = (systemLine: string, printedLine: string) =>
  systemLine === printedLine ||
  (systemLine.endsWith(CUT_MARK) && printedLine.startsWith(systemLine.slice(0, -CUT_MARK.length)));

const sayCrash = ({ signal, report }: Crashed) =>
  report.kind === "found" ? crashLine(report.summary) : `The app crashed: ${signal}.`;
