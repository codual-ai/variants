import type { Tree } from "@codual/variants-core/browser";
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
