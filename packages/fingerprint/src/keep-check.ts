import { type DesignAspect, type Keep, keepViolations } from "@codual/variants-core";
import { changedIn, compare } from "./compare.js";
import type { ScreenFacts } from "./facts.js";

export interface KeepViolation {
  aspect: DesignAspect;
  reasons: readonly [string, ...string[]];
}

/**
 * The kept aspects the variant changed, in core's fixed order, each with its reasons; empty when Keep holds. A layout
 * that couldn't be read on either side isn't checked.
 */
export function checkKeep(keep: Keep, base: ScreenFacts, variant: ScreenFacts): readonly KeepViolation[] {
  const comparison = compare(base, variant);
  const changed = new Set(changedIn(comparison));
  if (layoutUnavailable(base, variant)) changed.delete("layout");
  return keepViolations(keep, changed).flatMap((aspect) => {
    const result = comparison[aspect];
    return result.changed ? [{ aspect, reasons: result.reasons }] : [];
  });
}

/** Whether either screen's layout couldn't be read, so layout can't be compared. */
export const layoutUnavailable = (base: ScreenFacts, variant: ScreenFacts): boolean =>
  base.layoutUnavailable !== undefined || variant.layoutUnavailable !== undefined;
