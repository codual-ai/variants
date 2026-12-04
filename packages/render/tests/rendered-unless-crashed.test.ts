import { homedir } from "node:os";
import type { AppLaunch, LaunchOutcome } from "@codual/replay/crash";
import { describe, expect, it, vi } from "vitest";
import { crashError } from "../src/app-crash.js";
import { type CrashWatch, type RunningApp, renderedUnlessCrashed } from "../src/rendered-unless-crashed.js";
import type { ReportedElement } from "../src/screen-elements.js";
import type { Expectation } from "../src/signal-server.js";

const APP: RunningApp = {
  udid: "MINE-1",
  bundleId: "dev.variants.host",
  pid: 4242,
  appPath: "/tmp/VariantsHost.app",
  launchedAt: 1_000,
};
const CRASH_LINE = "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).";
const SLOW = new Error('The screen didn\'t render: no "rendered" signal within 20 s.');

function expectation(rendered: Promise<ReportedElement[]>): Expectation {
  rendered.catch(() => {});
  return { rendered, cancel: vi.fn() };
}

const never = <T>() => new Promise<T>(() => {});

/** A watch whose app exits at `exitedAt` (or never), and whose log says `crash`. */
function watch(exitedAt: number | undefined, crash: Error | undefined): CrashWatch {
  return {
    waitForExit: () => (exitedAt === undefined ? never() : Promise.resolve(exitedAt)),
    crashError: vi.fn(async () => crash),
  };
}

describe("a render whose app may crash", () => {
  it("ends at once with the crash when the app's process dies of one", async () => {
    const waiting = expectation(never());
    const crashed = watch(2_000, new Error(CRASH_LINE));
    await expect(renderedUnlessCrashed(waiting, APP, crashed)).rejects.toThrow(CRASH_LINE);
    expect(crashed.crashError).toHaveBeenCalledWith({ ...APP, exitedAt: 2_000 });
    expect(waiting.cancel).toHaveBeenCalled();
  });

  it("keeps waiting, so a slow simulator is still tried again, when the app ended without crashing", async () => {
    const waiting = expectation(Promise.reject(SLOW));
    await expect(renderedUnlessCrashed(waiting, APP, watch(2_000, undefined))).rejects.toBe(SLOW);
    expect(waiting.cancel).not.toHaveBeenCalled();
  });

  it("times out as before while the app is still running", async () => {
    const running = watch(undefined, undefined);
    await expect(renderedUnlessCrashed(expectation(Promise.reject(SLOW)), APP, running)).rejects.toBe(SLOW);
    expect(running.crashError).not.toHaveBeenCalled();
  });

  it("returns what the app drew, and stops watching it", async () => {
    let stopped: AbortSignal | undefined;
    const drawing: CrashWatch = {
      waitForExit: (_pid, signal) => {
        stopped = signal;
        return never();
      },
      crashError: async () => undefined,
    };
    await expect(renderedUnlessCrashed(expectation(Promise.resolve([])), APP, drawing)).resolves.toEqual([]);
    expect(stopped?.aborted).toBe(true);
  });
});

describe("the crash a preview fails with", () => {
  const launch: AppLaunch = { ...APP, exitedAt: 2_000 };
  const crashed = (report: Extract<LaunchOutcome, { kind: "crashed" }>["report"]) => async () =>
    ({ kind: "crashed", signal: "SIGTRAP", report }) as const;

  it("is the line where the user's code crashed, from the crash report, with no home folder", async () => {
    const summary = {
      exception: "EXC_BREAKPOINT",
      frames: ["StickerDeck.card(at:) (StickerDeck.swift:42)"],
      time: "",
    };
    const error = await crashError(launch, crashed({ kind: "found", summary, text: "" }));
    expect(error?.message).toBe(CRASH_LINE);
    const inHome = { exception: `EXC_BAD_ACCESS at ${homedir()}/Shop`, frames: [], time: "" };
    const hidden = await crashError(launch, crashed({ kind: "found", summary: inHome, text: "" }));
    expect(hidden?.message).toBe("The app crashed: EXC_BAD_ACCESS at ~/Shop.");
  });

  it("is the signal alone when no report came in time", async () => {
    const error = await crashError(launch, crashed({ kind: "not-found", reason: "No report." }));
    expect(error?.message).toBe("The app crashed: SIGTRAP.");
  });

  it.each<LaunchOutcome>([
    { kind: "not-crashed" },
    { kind: "unclear", reason: "SIGKILL" },
    { kind: "unknown", reason: "No log." },
  ])("is none when the log names no crash: %j", async (outcome) => {
    expect(await crashError(launch, async () => outcome)).toBeUndefined();
  });
});
