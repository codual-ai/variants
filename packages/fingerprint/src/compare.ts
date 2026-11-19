import { type Aspect, keepSchema } from "@variance/core";
import { type Comparison, comparisonOf } from "./changes.js";
import type { ScreenFacts } from "./facts.js";
import { journeyReasons } from "./journey.js";
import { layoutReasons } from "./layout.js";
import { lookPlacementReasons, lookReasons } from "./look.js";
import { lookUsesOf } from "./look-values.js";
import { checkDepth } from "./shapes.js";
import { textPlacementReasons, textReasons } from "./text.js";

export type ScreenComparison = Readonly<Record<Aspect, Comparison>>;

/**
 * For each aspect, whether the variant changed it from the base, with readable reasons when it did. Throws when a
 * layout nests deeper than `MAX_LAYOUT_DEPTH`.
 */
export function compare(baseFacts: ScreenFacts, variantFacts: ScreenFacts): ScreenComparison {
  checkDepth(baseFacts.layout, variantFacts.layout);
  const base = { ...baseFacts, tokens: lookUsesOf(baseFacts.tokens) };
  const variant = { ...variantFacts, tokens: lookUsesOf(variantFacts.tokens) };
  const layout = layoutReasons(base.layout, variant.layout);
  const look = lookReasons(base.tokens, variant.tokens);
  const text = textReasons(base.strings, variant.strings);
  // With the layout unchanged, each place on screen can be matched up, so a value moved between places shows.
  const sameLayout = layout.length === 0;
  return {
    layout: comparisonOf(layout),
    look: comparisonOf(sameLayout && look.length === 0 ? lookPlacementReasons(base, variant) : look),
    text: comparisonOf(sameLayout && text.length === 0 ? textPlacementReasons(base, variant) : text),
    journey: comparisonOf(journeyReasons(base.journey, variant.journey)),
  };
}

/** The aspects the variant changed from the base. */
export function changedAspects(base: ScreenFacts, variant: ScreenFacts): ReadonlySet<Aspect> {
  return changedIn(compare(base, variant));
}

const ASPECTS: readonly Aspect[] = keepSchema.keyof().options;

export function changedIn(comparison: ScreenComparison): ReadonlySet<Aspect> {
  return new Set(ASPECTS.filter((aspect) => comparison[aspect].changed));
}
