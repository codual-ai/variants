import { type Aspect, type Keep, keepViolations } from "@variance/core";
import { changedIn, compare } from "./compare.js";
import type { ScreenFacts } from "./facts.js";

export interface KeepViolation {
  aspect: Aspect;
  reasons: readonly [string, ...string[]];
}

/** The kept aspects the variant changed, in core's fixed order, each with its reasons; empty when Keep holds. */
export function checkKeep(keep: Keep, base: ScreenFacts, variant: ScreenFacts): readonly KeepViolation[] {
  const comparison = compare(base, variant);
  return keepViolations(keep, changedIn(comparison)).flatMap((aspect) => {
    const result = comparison[aspect];
    return result.changed ? [{ aspect, reasons: result.reasons }] : [];
  });
}
