import type { NetworkCapture, NetworkEntry, NetworkReading } from "@codual/replay/crash";
import { describe, expect, it, vi } from "vitest";
import { createAppRecordings, startAppNetwork } from "../src/app-network.js";

const CODUAL = "http://127.0.0.1:51234";

/** A GET of `url`, answered 200. */
const requestTo = (url: string): NetworkEntry => ({
  startedAt: 1_000,
  durationMs: 50,
  method: "GET",
  url,
  request: { headers: {} },
  outcome: { kind: "response", status: 200, headers: {} },
});

/** A capture whose app launches with `CODUAL_REPLAY_NETLOG` and whose reading is `reading`. */
function capture(reading: Promise<NetworkReading>): NetworkCapture {
  return {
    environment: { CODUAL_REPLAY_NETLOG: "/tmp/network.jsonl" },
    readActivity: async () => ({ kind: "unseen" }),
    stop: vi.fn(() => reading),
  };
}

describe("the requests of a preview's app", () => {
  it("launches the app recording them, and gives its own requests without Codual's, once", async () => {
    const cart = requestTo("https://api.example.com/cart");
    const entries = [requestTo(`${CODUAL}/request?after=`), cart, requestTo(`${CODUAL}/signal`)];
    const recording = capture(Promise.resolve({ kind: "recorded", entries, notes: [] }));
    const network = await startAppNetwork({ codualOrigin: CODUAL, startCapture: async () => recording });
    expect(network.environment).toEqual({ CODUAL_REPLAY_NETLOG: "/tmp/network.jsonl" });
    expect(await network.stop()).toEqual([cart]);
    expect(await network.stop()).toEqual([cart]);
    expect(recording.stop).toHaveBeenCalledTimes(1);
  });

  it("launches the app without recording when recording can't start, and gives no requests", async () => {
    const network = await startAppNetwork({
      codualOrigin: CODUAL,
      startCapture: async () => Promise.reject(new Error("xcrun: error: unable to find utility clang")),
    });
    expect(network.environment).toEqual({});
    expect(await network.stop()).toEqual([]);
  });

  it("gives no requests when they couldn't be recorded or read", async () => {
    const unwatched = capture(Promise.resolve({ kind: "unavailable", reason: "Network log unavailable." }));
    const unreadable = capture(Promise.reject(new Error("EACCES")));
    for (const recording of [unwatched, unreadable]) {
      const network = await startAppNetwork({ codualOrigin: CODUAL, startCapture: async () => recording });
      expect(await network.stop()).toEqual([]);
    }
  });

  it("gives no requests once the recording filled up, as its last requests are missing", async () => {
    const entries = Array.from({ length: 2_001 }, (_, index) =>
      requestTo(`https://api.example.com/${index}`),
    );
    const full = capture(Promise.resolve({ kind: "recorded", entries, notes: [] }));
    const network = await startAppNetwork({ codualOrigin: CODUAL, startCapture: async () => full });
    expect(await network.stop()).toEqual([]);
  });

  it("counts requests it couldn't read toward a full recording", async () => {
    const entries = Array.from({ length: 2_000 }, (_, index) =>
      requestTo(`https://api.example.com/${index}`),
    );
    const notes = ["1 recorded requests couldn't be read."];
    const full = capture(Promise.resolve({ kind: "recorded", entries, notes }));
    const network = await startAppNetwork({ codualOrigin: CODUAL, startCapture: async () => full });
    expect(await network.stop()).toEqual([]);
  });

  it("stops starting when the renderer stops", async () => {
    const stopping = new AbortController();
    stopping.abort(new Error("The renderer stopped."));
    await expect(
      startAppNetwork({
        codualOrigin: CODUAL,
        signal: stopping.signal,
        startCapture: async () => Promise.reject(new Error("aborted")),
      }),
    ).rejects.toThrow("The renderer stopped.");
  });
});

describe("the recordings of an app launched again and again", () => {
  it("ends the recording before as the next starts, and the one under way when stopped", async () => {
    const first = capture(Promise.resolve({ kind: "recorded", entries: [], notes: [] }));
    const second = capture(Promise.resolve({ kind: "recorded", entries: [], notes: [] }));
    const captures = [first, second];
    const recordings = createAppRecordings({
      codualOrigin: CODUAL,
      startCapture: async () => captures.shift() ?? first,
    });
    await recordings.start();
    await recordings.start();
    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(second.stop).not.toHaveBeenCalled();
    await recordings.stop();
    expect(second.stop).toHaveBeenCalledTimes(1);
  });

  it("stops a recording that started as the host stopped, and says so", async () => {
    const stopping = new AbortController();
    const late = capture(Promise.resolve({ kind: "recorded", entries: [], notes: [] }));
    const recordings = createAppRecordings({
      codualOrigin: CODUAL,
      signal: stopping.signal,
      startCapture: async () => {
        stopping.abort(new Error("The renderer stopped."));
        return late;
      },
    });
    await expect(recordings.start()).rejects.toThrow("The renderer stopped.");
    expect(late.stop).toHaveBeenCalledTimes(1);
  });
});
