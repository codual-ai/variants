import { describe, expect, it } from "vitest";
import {
  DEFAULT_FIXED,
  type DesignAspect,
  type Keep,
  keepSchema,
  keepViolations,
  leavesRoom,
} from "../src/index.js";

const KEEP_ALL_BUT_LAYOUT: Keep = { concept: false, layout: false, look: true, text: true, journey: true };

describe("keepViolations", () => {
  it("allows changes to aspects that aren't kept", () => {
    expect(keepViolations(KEEP_ALL_BUT_LAYOUT, new Set<DesignAspect>(["layout"]))).toEqual([]);
  });

  it("lists every kept aspect the candidate changed, in a fixed order", () => {
    const changed = new Set<DesignAspect>(["journey", "layout", "look"]);
    expect(keepViolations(KEEP_ALL_BUT_LAYOUT, changed)).toEqual(["look", "journey"]);
  });

  it("allows anything when nothing is kept", () => {
    const keepNothing: Keep = { concept: false, layout: false, look: false, text: false, journey: false };
    expect(keepViolations(keepNothing, new Set<DesignAspect>(["layout", "look", "text", "journey"]))).toEqual(
      [],
    );
  });

  it("leaves the concept free by default and in a Keep saved before it could be fixed", () => {
    expect(DEFAULT_FIXED.concept).toBe(false);
    const saved = { layout: true, look: false, text: true, journey: true };
    expect(keepSchema.parse(saved)).toEqual({ ...saved, concept: false });
    expect(keepSchema.parse({ ...saved, concept: true }).concept).toBe(true);
  });
});

describe("leavesRoom", () => {
  it("needs one of Layout, Colors & type and Text free", () => {
    expect(leavesRoom(KEEP_ALL_BUT_LAYOUT)).toBe(true);
    expect(leavesRoom({ ...KEEP_ALL_BUT_LAYOUT, layout: true, journey: false })).toBe(false);
  });
});
