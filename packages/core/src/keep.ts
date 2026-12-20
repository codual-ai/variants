import type { Keep } from "./schema.js";

export type Aspect = keyof Keep;

/** The aspects Codual reads from code; the concept is held by the plan instead. */
export const DESIGN_ASPECTS = ["layout", "look", "text", "journey"] as const satisfies readonly Aspect[];

export type DesignAspect = (typeof DESIGN_ASPECTS)[number];

/** Stay on brand, with new concepts: colors and type, text and the user journey are fixed, and the layout is free. */
export const DEFAULT_FIXED: Keep = { concept: false, layout: false, look: true, text: true, journey: true };

/** Nothing fixed, for an ask that says itself what to change. */
export const NOTHING_FIXED: Keep = {
  concept: false,
  layout: false,
  look: false,
  text: false,
  journey: false,
};

/** Layout, Colors & type and Text: fixing all three leaves an ask nothing to show, so one stays free. */
const ROOM_ASPECTS = ["layout", "look", "text"] as const satisfies readonly DesignAspect[];

export const NO_ROOM = "Leave one of Layout, Colors & type and Text unlocked so Codual has room to explore.";

export const leavesRoom = (keep: Keep): boolean => ROOM_ASPECTS.some((aspect) => !keep[aspect]);

/** The kept aspects a candidate changed, in a fixed order; empty when it respects `keep`. */
export function keepViolations(keep: Keep, changed: ReadonlySet<DesignAspect>): readonly DesignAspect[] {
  return DESIGN_ASPECTS.filter((aspect) => keep[aspect] && changed.has(aspect));
}
