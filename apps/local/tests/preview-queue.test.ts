import type { ScreenSummary } from "@codual/variants-runner";
import { describe, expect, it } from "vitest";
import { drawOrder, PreviewQueue } from "../src/server/preview-queue.js";
import { fakeFacts } from "./helpers/fakes.js";

const screen = (name: string, framework: ScreenSummary["framework"] = "swiftui"): ScreenSummary => ({
  id: `${framework}:${name}`,
  name,
  file: `${name}.swift`,
  framework,
});
const HOME = screen("Home");
const SETTINGS = screen("Settings");
const GAME = screen("Game");
const RESULTS = screen("Results");

/** A queue whose draws finish only when the test says, recording each screen as it starts. */
function slowQueue() {
  const started: string[] = [];
  const finish: Array<() => void> = [];
  const queue = new PreviewQueue((screenId) => {
    started.push(screenId);
    return new Promise((resolve) => finish.push(resolve));
  });
  const finishNext = async () => {
    finish.shift()?.();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { queue, started, finishNext };
}

describe("drawOrder", () => {
  it("puts the screens the opened one links to first, then the rest best first, on its platform only", () => {
    const facts = fakeFacts();
    const app = {
      ...facts,
      screens: () => [HOME, SETTINGS, screen("Paywall", "react-native"), GAME, RESULTS],
      screenFacts: () => ({
        ...facts.screenFacts({ kind: "screen", screen: HOME.id }),
        journey: {
          screens: [HOME.id],
          actions: [{ target: GAME.id }, { target: HOME.id }, { target: GAME.id }],
        },
      }),
    };
    expect(drawOrder(app, HOME)).toEqual([GAME.id, SETTINGS.id, RESULTS.id]);
  });
});

describe("PreviewQueue", () => {
  it("draws one screen at a time, and a new line-up replaces what was waiting", async () => {
    const { queue, started, finishNext } = slowQueue();
    queue.lineUp([HOME.id, SETTINGS.id, GAME.id]);
    expect(started).toEqual([HOME.id]);
    queue.lineUp([RESULTS.id, SETTINGS.id]);
    await finishNext();
    await finishNext();
    expect(started).toEqual([HOME.id, RESULTS.id, SETTINGS.id]);
  });

  it("waits while any hold is on, and goes on once all are released", async () => {
    const { queue, started, finishNext } = slowQueue();
    queue.lineUp([HOME.id, SETTINGS.id]);
    const firstAsk = queue.hold();
    const secondAsk = queue.hold();
    await finishNext();
    expect(started).toEqual([HOME.id]);
    firstAsk();
    firstAsk();
    expect(started).toEqual([HOME.id]);
    secondAsk();
    expect(started).toEqual([HOME.id, SETTINGS.id]);
  });

  it("stops on close, after the screen being drawn", async () => {
    const { queue, started, finishNext } = slowQueue();
    queue.lineUp([HOME.id, SETTINGS.id]);
    let closedCount = 0;
    const closing = [queue.close(), queue.close()].map((closed) =>
      closed.then(() => {
        closedCount += 1;
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(closedCount).toBe(0);
    await finishNext();
    await Promise.all(closing);
    queue.lineUp([GAME.id]);
    expect(started).toEqual([HOME.id]);
  });

  it("goes on after a screen fails to draw", async () => {
    const started: string[] = [];
    const queue = new PreviewQueue(async (screenId) => {
      started.push(screenId);
      if (started.length === 1) throw new Error("The simulator is not booted");
    });
    queue.lineUp([HOME.id, SETTINGS.id]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(started).toEqual([HOME.id, SETTINGS.id]);
  });
});
