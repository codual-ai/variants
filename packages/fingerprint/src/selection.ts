import { type Comparison, comparisonOf, sameList, setDifference } from "./changes.js";
import { comparedUsesOf } from "./compared-uses.js";
import { type CodeSpan, type ScreenFacts, TOKEN_GROUPS } from "./facts.js";
import { outsideLayoutReasons, variantSelection } from "./selection-layout.js";
import { checkDepth } from "./shapes.js";
import { inSourceOrder, type Place, placeOf } from "./spans.js";
import { ASPECT_OF, GROUP_NAMES, useKey } from "./token-reasons.js";

/**
 * Whether anything outside the selected part changed, in any aspect: for keeping the rest of the screen.
 * `selection` is the part's span in the base; its span in the variant is found from the layout root's (see
 * `variantSelection`).
 */
export function outsideSelectionChanged(
  base: ScreenFacts,
  variant: ScreenFacts,
  selection: CodeSpan,
): Comparison {
  checkDepth(base.layout, variant.layout);
  const rewritten = variantSelection(base.layout, variant.layout, selection);
  if (rewritten === undefined) return comparisonOf(["layout: the selection isn't in the screen's layout"]);
  const reasons = outsideLayoutReasons(base.layout, variant.layout, selection, rewritten);
  const sameOutside = <T extends { span?: CodeSpan | undefined }>(
    baseItems: readonly T[],
    variantItems: readonly T[],
    keyOf: (item: T) => string,
  ) => {
    const before = keysByPlace(baseItems, selection, keyOf);
    const after = keysByPlace(variantItems, rewritten, keyOf);
    return OUTSIDE.every((place) => sameList(before[place], after[place]));
  };
  const [baseTokens, variantTokens] = [comparedUsesOf(base.tokens), comparedUsesOf(variant.tokens)];
  for (const group of TOKEN_GROUPS) {
    if (!sameOutside(baseTokens[group], variantTokens[group], useKey)) {
      reasons.push(`${ASPECT_OF[group]}: ${GROUP_NAMES[group]} changed outside the selection`);
    }
  }
  if (!sameOutside(base.strings, variant.strings, (use) => use.text)) {
    reasons.push("text: strings changed outside the selection");
  }
  if (!sameOutside(base.journey.actions, variant.journey.actions, (action) => action.target)) {
    reasons.push("journey: actions outside the selection lead somewhere new");
  }
  const screens = setDifference(base.journey.screens, variant.journey.screens);
  if (screens.removed.length + screens.added.length > 0) reasons.push("journey: the flow's screens changed");
  return comparisonOf(reasons);
}

const OUTSIDE: readonly Place[] = ["before", "after", "elsewhere"];

/** The keys of the facts in each place against `selection`, in source order. */
function keysByPlace<T extends { span?: CodeSpan | undefined }>(
  items: readonly T[],
  selection: CodeSpan,
  keyOf: (item: T) => string,
): Readonly<Record<Place, string[]>> {
  const keys: Record<Place, string[]> = { inside: [], before: [], after: [], elsewhere: [] };
  for (const item of inSourceOrder(items)) keys[placeOf(item.span, selection)].push(keyOf(item));
  return keys;
}
