import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoRetries } from "../src/server/auto-retries.js";
import type { FailureKind } from "../src/server/preview-failure.js";
import {
  type FailedPreview,
  MAX_AUTO_TRIES,
  nextRetry,
  type RetryRecord,
  type SimulatorBeforeTry,
} from "../src/server/preview-retries.js";

const WAIT_MS = 1_000;
const failed = (key: string, failure: FailureKind = "simulator"): FailedPreview => ({ key, failure });
const records = (entries: Record<string, RetryRecord> = {}) => new Map(Object.entries(entries));

describe("which failed preview to draw again", () => {
  it("retries only what the simulator caused, never the code or a missing setup, newest first", () => {
    const none = nextRetry([failed("a", "code"), failed("b", "setup")], records(), 0, WAIT_MS);
    expect(none).toEqual({ action: "none" });
    const next = nextRetry([failed("a", "code"), failed("new"), failed("old")], records(), 0, WAIT_MS);
    expect(next).toEqual({ action: "retry", preview: failed("new"), simulator: "as is" });
  });

  it("waits after a failure, saying when the soonest is due", () => {
    const tried = records({ a: { tries: 1, failedAt: 500 }, b: { tries: 0, failedAt: 200 } });
    expect(nextRetry([failed("a"), failed("b")], tried, 900, WAIT_MS)).toEqual({
      action: "wait",
      until: 1_200,
    });
    expect(nextRetry([failed("a"), failed("b")], tried, 1_200, WAIT_MS)).toMatchObject({
      preview: { key: "b" },
    });
  });

  it("restarts the simulator before the last try only", () => {
    const simulatorBefore = (tries: number) =>
      nextRetry([failed("a")], records({ a: { tries, failedAt: 0 } }), WAIT_MS, WAIT_MS);
    expect([0, 1, 2].map((tries) => simulatorBefore(tries))).toMatchObject([
      { simulator: "as is" },
      { simulator: "as is" },
      { simulator: "restarted" },
    ]);
    expect(simulatorBefore(MAX_AUTO_TRIES)).toEqual({ action: "none" });
  });
});

describe("drawing failed previews again by themselves", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Retries over `failing`, as the app does: a redraw that draws leaves the list, one that fails is noted. */
  function retriesOver(failing: FailedPreview[], drawsAgain = () => false) {
    const previews = { failing };
    let finish = () => {};
    const redraw = vi.fn(
      (preview: FailedPreview, _simulator: SimulatorBeforeTry) =>
        new Promise<void>((resolve) => {
          retries.noteTry(preview.key);
          finish = () => {
            if (drawsAgain()) previews.failing = previews.failing.filter((each) => each !== preview);
            else retries.noteFailure(preview.key);
            resolve();
          };
        }),
    );
    const fail = vi.fn();
    const retries = new AutoRetries({ failedPreviews: () => previews.failing, redraw, fail }, WAIT_MS);
    return { retries, redraw, fail, previews, finish: () => finish() };
  }

  it("retries one at a time, and looks again after each, so a sign that came meanwhile isn't lost", async () => {
    const { retries, redraw, previews, finish } = retriesOver([failed("a")], () => true);
    retries.retryNext();
    previews.failing = [...previews.failing, failed("b")];
    retries.retryNext();
    expect(redraw).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(redraw.mock.calls.map(([preview]) => preview.key)).toEqual(["a", "b"]);
  });

  it(`retries a lone failure again after each wait, by itself, at most ${MAX_AUTO_TRIES} times`, async () => {
    const { retries, redraw, finish } = retriesOver([failed("a")]);
    retries.noteFailure("a");
    retries.retryNext();
    for (let tried = 1; tried <= MAX_AUTO_TRIES; tried += 1) {
      await vi.advanceTimersByTimeAsync(WAIT_MS - 1);
      expect(redraw).toHaveBeenCalledTimes(tried - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(redraw).toHaveBeenCalledTimes(tried);
      finish();
    }
    await vi.advanceTimersByTimeAsync(WAIT_MS * 10);
    expect(redraw).toHaveBeenCalledTimes(MAX_AUTO_TRIES);
    expect(redraw.mock.calls.map(([, simulator]) => simulator)).toEqual(["as is", "as is", "restarted"]);
    expect(vi.getTimerCount()).toBe(0);
    expect(retries.isOutOfTries("a")).toBe(true);
    // Load again gives it a fresh set of tries.
    retries.forget("a");
    expect(retries.isOutOfTries("a")).toBe(false);
    retries.retryNext();
    expect(redraw).toHaveBeenCalledTimes(MAX_AUTO_TRIES + 1);
  });

  it("never counts a try dropped from line before it started, as its screen closed", async () => {
    const { retries, redraw, previews } = retriesOver([]);
    redraw.mockImplementation(async () => {
      previews.failing = [];
    });
    for (let opened = 1; opened <= MAX_AUTO_TRIES + 1; opened += 1) {
      previews.failing = [failed("a")];
      retries.retryNext();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(redraw).toHaveBeenCalledTimes(MAX_AUTO_TRIES + 1);
    expect(retries.isOutOfTries("a")).toBe(false);
  });

  it("tells what went wrong in a retry, and goes on", async () => {
    const { retries, redraw, fail } = retriesOver([failed("a")]);
    const broken = new Error("The line broke.");
    redraw.mockRejectedValueOnce(broken);
    retries.retryNext();
    await vi.advanceTimersByTimeAsync(0);
    expect(fail).toHaveBeenCalledWith(broken);
    expect(redraw).toHaveBeenCalledTimes(2);
  });

  it("starts nothing once closed, even when a retry ends or a wait is over, and leaves no timer behind", async () => {
    const { retries, redraw, finish } = retriesOver([failed("a"), failed("b")], () => true);
    retries.noteFailure("b");
    retries.retryNext();
    retries.close();
    finish();
    retries.retryNext();
    await vi.advanceTimersByTimeAsync(WAIT_MS * 10);
    expect(redraw).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
