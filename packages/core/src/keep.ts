import { type Keep, keepSchema } from "./schema.js";

export type Aspect = keyof Keep;

const ASPECTS: readonly Aspect[] = keepSchema.keyof().options;

/** Stay on brand: colors and type, text and the user journey are fixed, and the layout is free. */
export const DEFAULT_FIXED: Keep = { layout: false, look: true, text: true, journey: true };

/** The kept aspects a candidate changed, in a fixed order; empty when it respects `keep`. */
export function keepViolations(keep: Keep, changed: ReadonlySet<Aspect>): readonly Aspect[] {
  return ASPECTS.filter((aspect) => keep[aspect] && changed.has(aspect));
}
