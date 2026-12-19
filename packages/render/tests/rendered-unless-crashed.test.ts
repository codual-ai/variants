import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { AppLaunch, LaunchOutcome, NetworkEntry } from "@codual/replay/crash";
import { describe, expect, it, vi } from "vitest";
import { AppCrash, crashError, crashedAtLaunch } from "../src/app-crash.js";
import { lastPrintedLines } from "../src/app-output.js";
import { renderEach } from "../src/render-loop.js";
import { type CrashWatch, type RunningApp, renderedUnlessCrashed } from "../src/rendered-unless-crashed.js";
import type { ReportedElement } from "../src/screen-elements.js";
import type { Expectation } from "../src/signal-server.js";
import { tempDir } from "./helpers/temp.js";

const CART_REQUEST: NetworkEntry = {
  startedAt: 1_500,
  durationMs: 80,
  method: "GET",
  url: "https://api.example.com/cart",
  request: { headers: {} },
  outcome: {
    kind: "response",
    status: 200,
    headers: {},
    body: { kind: "text", text: '{"amount": {"value": 12.5}}', bytes: 27, truncated: false },
  },
};

const APP: RunningApp = {
  udid: "MINE-1",
  bundleId: "dev.variants.host",
  pid: 4242,
  appPath: "/tmp/VariantsHost.app",
  launchedAt: 1_000,
  output: "/tmp/app-output.log",
  network: { environment: {}, stop: async () => [CART_REQUEST] },
};
const CRASH_LINE = "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).";
const SLOW = new Error('The screen didn\'t render: no "rendered" signal within 20 s.');

function expectation(rendered: Promise<ReportedElement[]>): Expectation {
  rendered.catch(() => {});
  return { rendered, cancel: vi.fn() };
}

const never = <T>() => new Promise<T>(() => {});

/** A watch whose app exits at `exitedAt` (or never), and whose log says `crash`. */
function watch(exitedAt: number | undefined, crash: AppCrash | undefined): CrashWatch {
  return {
    waitForExit: () => (exitedAt === undefined ? never() : Promise.resolve(exitedAt)),
    lastPrintedLines: vi.fn(async () => ["Dealing 52 cards", "Showing card 52"]),
    crashError: vi.fn(async () => crash),
  };
}

describe("a render whose app may crash", () => {
  it("ends at once with the crash when the app's process dies of one", async () => {
    const waiting = expectation(never());
    const crashed = watch(2_000, new AppCrash(CRASH_LINE, CRASH_LINE));
    await expect(renderedUnlessCrashed(waiting, APP, crashed)).rejects.toThrow(CRASH_LINE);
    const { output: _output, network: _network, ...launched } = APP;
    expect(crashed.lastPrintedLines).toHaveBeenCalledWith(APP.output);
    expect(crashed.crashError).toHaveBeenCalledWith(
      { ...launched, exitedAt: 2_000 },
      { lastLines: ["Dealing 52 cards", "Showing card 52"], requests: [CART_REQUEST] },
    );
    expect(waiting.cancel).toHaveBeenCalled();
  });

  it("still tells the crash, saying so, when what the app printed can't be read", async () => {
    const crashed = {
      ...watch(2_000, new AppCrash(CRASH_LINE, CRASH_LINE)),
      lastPrintedLines: async () => Promise.reject(new Error("EACCES")),
    };
    await expect(renderedUnlessCrashed(expectation(never()), APP, crashed)).rejects.toThrow(CRASH_LINE);
    expect(crashed.crashError).toHaveBeenCalledWith(expect.anything(), {
      lastLines: ["Codual couldn't read what the app printed: EACCES"],
      requests: [CART_REQUEST],
    });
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
    expect(running.lastPrintedLines).not.toHaveBeenCalled();
  });

  it("returns what the app drew, and stops watching it", async () => {
    let stopped: AbortSignal | undefined;
    const drawing: CrashWatch = {
      waitForExit: (_pid, signal) => {
        stopped = signal;
        return never();
      },
      lastPrintedLines: async () => [],
      crashError: async () => undefined,
    };
    await expect(renderedUnlessCrashed(expectation(Promise.resolve([])), APP, drawing)).resolves.toEqual([]);
    expect(stopped?.aborted).toBe(true);
  });
});

describe("the crash a preview fails with", () => {
  const { output: _output, network: _network, ...launched } = APP;
  const launch: AppLaunch = { ...launched, exitedAt: 2_000 };
  const crashed = (
    report: Extract<LaunchOutcome, { kind: "crashed" }>["report"],
    systemLines: string[] = [],
  ) => ({
    outcome: async () => ({ kind: "crashed", signal: "SIGTRAP", report }) as const,
    systemLines: async () => systemLines,
  });

  it("is the line where the user's code crashed, from the crash report, with no home folder", async () => {
    const summary = {
      exception: "EXC_BREAKPOINT",
      frames: ["StickerDeck.card(at:) (StickerDeck.swift:42)"],
      time: "",
    };
    const error = await crashError(launch, {}, crashed({ kind: "found", summary, text: "" }));
    expect(error?.message).toBe(
      "The app crashed: EXC_BREAKPOINT at StickerDeck.card(at:) (StickerDeck.swift:42).",
    );
    const inHome = { exception: `EXC_BAD_ACCESS at ${homedir()}/Shop`, frames: [], time: "" };
    const hidden = await crashError(launch, {}, crashed({ kind: "found", summary: inHome, text: "" }));
    expect(hidden?.message).toBe("The app crashed: EXC_BAD_ACCESS at ~/Shop.");
  });

  it("keeps the whole picture for the agent: the line, the app's frames and why it died, with no home folder", async () => {
    const summary = {
      exception: "EXC_BREAKPOINT",
      failure: "Index out of range",
      frames: [
        "StickerDeck.card(at:) (StickerDeck.swift:42)",
        `GameScreen.body.getter (${homedir()}/Shop/GameScreen.swift:18)`,
      ],
      time: "2026-12-04 10:00:00 -0800",
    };
    const error = await crashError(launch, {}, crashed({ kind: "found", summary, text: "" }));
    expect(error?.message).toBe(
      "The app crashed: Index out of range at StickerDeck.card(at:) (StickerDeck.swift:42).",
    );
    expect(error?.detail).toContain(error?.message);
    expect(error?.detail).toContain("GameScreen.body.getter (~/Shop/GameScreen.swift:18)");
    expect(error?.detail).toContain("SIGTRAP");
    const printed = await crashError(
      launch,
      { lastLines: ["Dealing 52 cards", `Saved to ${homedir()}/deck.json`] },
      crashed({ kind: "found", summary, text: "" }),
    );
    expect(printed?.detail).toContain("The app's last printed lines");
    expect(printed?.detail).toContain("Dealing 52 cards\nSaved to ~/deck.json");
    expect(printed?.message).toBe(error?.message);
    expect(error?.detail).not.toContain(homedir());
  });

  it("adds what the app wrote to the system log before what it printed, once each", async () => {
    const summary = { exception: "EXC_BREAKPOINT", frames: [], time: "" };
    const error = await crashError(
      launch,
      { lastLines: ["Dealing 52 cards", `Saved to ${homedir()}/deck.json`] },
      crashed({ kind: "found", summary, text: "" }, [
        "Fatal error: Index out of range",
        "Saved to ~/deck.json",
      ]),
    );
    expect(error?.detail).toContain(
      "Fatal error: Index out of range\nDealing 52 cards\nSaved to ~/deck.json",
    );
    expect(error?.detail.match(/Saved to/g)).toHaveLength(1);
    const long = "d".repeat(1_200);
    const cut = await crashError(
      launch,
      { lastLines: [long] },
      crashed({ kind: "found", summary, text: "" }, [`${long.slice(0, 1_000)}…`]),
    );
    expect(cut?.detail).not.toContain("…");
  });

  it("keeps what the app printed when long system log lines would crowd it out", async () => {
    const summary = { exception: "EXC_BREAKPOINT", frames: [], time: "" };
    const long = Array.from({ length: 4 }, (_, index) => `${index}`.repeat(1_000));
    const error = await crashError(
      launch,
      { lastLines: ["Deck ready"] },
      crashed({ kind: "found", summary, text: "" }, long),
    );
    expect(error?.detail.endsWith("Deck ready")).toBe(true);
  });

  it("adds the app's last requests and what came back, above what it logged and printed", async () => {
    const summary = { exception: "EXC_BREAKPOINT", frames: [], time: "" };
    const error = await crashError(
      launch,
      { lastLines: ["Pay tapped"], requests: [CART_REQUEST] },
      crashed({ kind: "found", summary, text: "" }),
    );
    expect(error?.detail).toContain(
      'GET 200 https://api.example.com/cart\n  response: {"amount": {"value": 12.5}}\nThe app\'s last printed lines',
    );
    expect(error?.detail.endsWith("Pay tapped")).toBe(true);
  });

  it("is the signal alone when no report came in time", async () => {
    const error = await crashError(launch, {}, crashed({ kind: "not-found", reason: "No report." }));
    expect(error?.message).toBe("The app crashed: SIGTRAP.");
  });

  it.each<LaunchOutcome>([
    { kind: "not-crashed" },
    { kind: "unclear", reason: "SIGKILL" },
    { kind: "unknown", reason: "No log." },
  ])("is none when the log names no crash: %j", async (outcome) => {
    const systemLines = vi.fn(async () => ["never read"]);
    expect(await crashError(launch, {}, { outcome: async () => outcome, systemLines })).toBeUndefined();
    expect(systemLines).not.toHaveBeenCalled();
  });
});

describe("a variant whose app crashed", () => {
  it("fails with the crash's line, and carries the whole picture beside it", async () => {
    const host = {
      show: async () => {
        throw new AppCrash(CRASH_LINE, `${CRASH_LINE}\nSignal: SIGTRAP.`);
      },
      capture: never<Uint8Array>,
    };
    const results = [];
    for await (const result of renderEach([{ id: "a", files: {} }], host)) results.push(result);
    expect(results).toEqual([
      { variantId: "a", error: CRASH_LINE, crashDetail: `${CRASH_LINE}\nSignal: SIGTRAP.` },
    ]);
  });
});

describe("what the app printed last", () => {
  it("is its last 20 lines, oldest first, read from the end of its output", async () => {
    const dir = await tempDir();
    const file = path.join(dir, "app-output.log");
    const printed = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`);
    await writeFile(file, `${"x".repeat(20_000)}\n${printed.join("\n")}\n\n`);
    const last = await lastPrintedLines(file);
    expect(last).toHaveLength(20);
    expect([last[0], last.at(-1)]).toEqual(["line 11", "line 30"]);
  });

  it("is nothing when the app printed nothing", async () => {
    expect(await lastPrintedLines(path.join(await tempDir(), "missing.log"))).toEqual([]);
  });
});

describe("an app that crashes before it's sent a design", () => {
  it("says it crashed as it started, keeping all that was read of it", () => {
    expect(crashedAtLaunch(new AppCrash(CRASH_LINE, "The whole report"))).toEqual(
      new AppCrash(
        "The app crashed as it started: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).",
        "The whole report",
      ),
    );
  });

  it("leaves any other failure as it is, so a slow simulator is still tried again", () => {
    expect(crashedAtLaunch(SLOW)).toBe(SLOW);
  });
});
