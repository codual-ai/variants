import type { Keep } from "./schema.js";

export type Aspect = keyof Keep;

/** The aspects Variance reads from code; the concept is held by the plan instead. */
export const DESIGN_ASPECTS = ["layout", "look", "text", "journey"] as const satisfies readonly Aspect[];

export type DesignAspect = (typeof DESIGN_ASPECTS)[number];

/** Stay on brand, with new concepts: colors and type, text and the user journey are fixed, and the layout is free. */
export const DEFAULT_FIXED: Keep = { concept: false, layout: false, look: true, text: true, journey: true };

/** The kept aspects a candidate changed, in a fixed order; empty when it respects `keep`. */
export function keepViolations(keep: Keep, changed: ReadonlySet<DesignAspect>): readonly DesignAspect[] {
  return DESIGN_ASPECTS.filter((aspect) => keep[aspect] && changed.has(aspect));
}
