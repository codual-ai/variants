import { type Aspect, keepSchema } from "@variance/core";
import { type Comparison, comparisonOf } from "./changes.js";
import { comparedUsesOf } from "./compared-uses.js";
import type { ScreenFacts } from "./facts.js";
import { journeyReasons } from "./journey.js";
import { layoutReasons } from "./layout.js";
import { checkDepth } from "./shapes.js";
import { textPlacementReasons, textReasons } from "./text.js";
import { groupsOf, tokenPlacementReasons, tokenReasons } from "./token-reasons.js";

export type ScreenComparison = Readonly<Record<Aspect, Comparison>>;

/**
 * For each aspect, whether the variant changed it from the base, with readable reasons when it did. Throws when a
 * layout nests deeper than `MAX_LAYOUT_DEPTH`.
 */
export function compare(baseFacts: ScreenFacts, variantFacts: ScreenFacts): ScreenComparison {
  checkDepth(baseFacts.layout, variantFacts.layout);
  const base = { ...baseFacts, tokens: comparedUsesOf(baseFacts.tokens) };
  const variant = { ...variantFacts, tokens: comparedUsesOf(variantFacts.tokens) };
  const tree = layoutReasons(base.layout, variant.layout);
  // With the tree unchanged, each place on screen can be matched up, so a value moved between places shows.
  const placed = (reasons: string[], placement: () => string[]) =>
    tree.length === 0 && reasons.length === 0 ? placement() : reasons;
  const tokensOf = (aspect: "layout" | "look") =>
    placed(tokenReasons(base.tokens, variant.tokens, groupsOf(aspect)), () =>
      tokenPlacementReasons(base, variant, groupsOf(aspect)),
    );
  return {
    layout: comparisonOf([...tree, ...tokensOf("layout")]),
    look: comparisonOf(tokensOf("look")),
    text: comparisonOf(
      placed(textReasons(base.strings, variant.strings), () => textPlacementReasons(base, variant)),
    ),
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
