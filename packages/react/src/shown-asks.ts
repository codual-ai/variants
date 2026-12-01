import type { Tree } from "@codual/variants-core/browser";
import { type RoundPlace, roundPlaces } from "./round-places.js";
import type { Ask } from "./types.js";

/** An ask as the workspace shows it: only the variants still in it, how many it set out to make, and its place. */
export interface ShownAsk extends Ask {
  readonly wanted: number;
  /** Where its round sits in the outline; `null` for a Refine that made a version, which is no round. */
  readonly place: RoundPlace | null;
}

/**
 * Leaves out the variants the agent couldn't get working; replacements take their place. An ask saved before
 * replacements wanted only the variants it kept, so it never reads as short. Places come from every ask and variant,
 * the left-out ones included, so leaving one out renumbers nothing.
 */
export function withoutSkipped(asks: readonly Ask[], tree: Tree): readonly ShownAsk[] {
  const places = roundPlaces(tree.variants[0]?.id ?? "", asks);
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  return asks.map((ask) => {
    const variants = ask.variants.filter((id) => {
      const state = byId.get(id)?.status.state;
      return state !== undefined && state !== "failed" && state !== "rejected";
    });
    return { ...ask, variants, wanted: ask.count ?? variants.length, place: places.get(ask.id) ?? null };
  });
}
