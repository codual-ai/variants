import { describe, expect, it } from "vitest";
import { type Aspect, type Keep, keepViolations } from "../src/index.js";

const KEEP_ALL_BUT_LAYOUT: Keep = { layout: false, look: true, text: true, journey: true };

describe("keepViolations", () => {
  it("allows changes to aspects that aren't kept", () => {
    expect(keepViolations(KEEP_ALL_BUT_LAYOUT, new Set<Aspect>(["layout"]))).toEqual([]);
  });

  it("lists every kept aspect the candidate changed, in a fixed order", () => {
    const changed = new Set<Aspect>(["journey", "layout", "look"]);
    expect(keepViolations(KEEP_ALL_BUT_LAYOUT, changed)).toEqual(["look", "journey"]);
  });

  it("allows anything when nothing is kept", () => {
    const keepNothing: Keep = { layout: false, look: false, text: false, journey: false };
    expect(keepViolations(keepNothing, new Set<Aspect>(["layout", "look", "text", "journey"]))).toEqual([]);
  });
});
