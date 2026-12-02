import type { Tree } from "@codual/variants-core";
import { describe, expect, it } from "vitest";
import { snapshotOf } from "../src/server/snapshot.js";
import type { ScreenState } from "../src/server/store.js";

describe("snapshotOf", () => {
  it("counts only the variants it shows, so a replaced variant isn't counted in the screen picker", () => {
    const screen = { id: "paywall", name: "Paywall", file: "Paywall.tsx" };
    const tree = {
      current: "original",
      variants: [
        { id: "original", parent: null, status: { state: "built" } },
        { id: "run/1", parent: "original", status: { state: "rejected", reason: "Too close" } },
        { id: "run/2", parent: "original", status: { state: "accepted" } },
      ],
    } as unknown as Tree;
    const screenState = {
      tree,
      views: {},
      asks: [{ id: "run", variants: ["run/1", "run/2"], count: 1, seconds: 10 }],
      queue: [],
      emptyAsks: [],
      used: null,
      fixed: {},
      names: {},
      starred: ["run/1", "run/2"],
      archived: [],
    } as unknown as ScreenState;
    const snapshot = snapshotOf({
      project: { name: "Acme Habits", branch: "main", agent: "Coding agent", canFind: false },
      screens: [screen],
      state: { screens: { paywall: screenState } } as never,
      screen,
      screenState,
      tree,
      rejected: new Set(),
      isQueueHeld: false,
      livePreview: () => undefined,
      isOutOfTries: () => false,
      lastUse: undefined,
      suggestions: [],
      layoutNote: undefined,
      unscanned: undefined,
      error: null,
    } as never);
    expect(snapshot.starred).toEqual(["run/2"]);
    expect(snapshot.project.screens[0]).toMatchObject({ kind: "screen", variants: 1 });
    expect(snapshot.asks[0]?.variants).toEqual(["run/2"]);
  });
});
