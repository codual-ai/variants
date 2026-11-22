import { multisetDifference, sameList, swapReasons } from "./changes.js";
import type { LayoutNode, StringUse } from "./facts.js";
import { keysByElement } from "./placement.js";

const quoted = (text: string) => JSON.stringify(text);

/** Why the text changed: the user-facing strings as a multiset, so moving a string elsewhere is left to `textPlacementReasons`. */
export function textReasons(base: readonly StringUse[], variant: readonly StringUse[]): string[] {
  const { removed, added } = multisetDifference(base.map(textOf), variant.map(textOf));
  return swapReasons("the text", removed, added, quoted);
}

/** For screens with the same layout: whether the strings moved between elements. */
export function textPlacementReasons(
  base: { layout: LayoutNode; strings: readonly StringUse[] },
  variant: { layout: LayoutNode; strings: readonly StringUse[] },
): string[] {
  const placed = keysByElement(base.layout, base.strings, textOf);
  return sameList(placed, keysByElement(variant.layout, variant.strings, textOf))
    ? []
    : ["text: strings in new places"];
}

const textOf = (use: StringUse) => use.text;
