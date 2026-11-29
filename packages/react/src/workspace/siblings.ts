import type { Tree } from "@codual/variants-core/browser";
import type { Siblings } from "../asks/variant-actions.js";
import type { ShownAsk } from "../shown-asks.js";
import { canPreview } from "../variant-state.js";

/** The variants of `variantId`'s round that can be previewed, in order; empty when it is in no round. */
export function roundmatesOf(asks: readonly ShownAsk[], tree: Tree, variantId: string): readonly string[] {
  const round = asks.find((ask) => ask.variants.includes(variantId));
  if (round === undefined) return [];
  return round.variants.filter((id) => {
    const variant = tree.variants.find((each) => each.id === id);
    return variant !== undefined && canPreview(variant);
  });
}

/** Where the variant sits in its round, stepping with `onPreview`; `null` when it has no round of two or more. */
export function siblingsOf(
  roundmates: readonly string[],
  variantId: string,
  onPreview: (variantId: string) => void,
): Siblings | null {
  const index = roundmates.indexOf(variantId);
  if (index === -1 || roundmates.length < 2) return null;
  const previous = roundmates[index - 1];
  const next = roundmates[index + 1];
  return {
    place: index + 1,
    of: roundmates.length,
    onPrevious: previous === undefined ? undefined : () => onPreview(previous),
    onNext: next === undefined ? undefined : () => onPreview(next),
  };
}
