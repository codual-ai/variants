import type { Tree } from "@codual/variants-core/browser";
import type { Ask } from "./types.js";

/** An ask as the workspace shows it: only the variants still in it, and how many it set out to make. */
export interface ShownAsk extends Ask {
  readonly wanted: number;
}

/**
 * Leaves out the variants the agent couldn't get working; replacements take their place. An ask saved before
 * replacements wanted only the variants it kept, so it never reads as short.
 */
export function withoutSkipped(asks: readonly Ask[], tree: Tree): readonly ShownAsk[] {
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  return asks.map((ask) => {
    const variants = ask.variants.filter((id) => {
      const state = byId.get(id)?.status.state;
      return state !== undefined && state !== "failed" && state !== "rejected";
    });
    return { ...ask, variants, wanted: ask.count ?? variants.length };
  });
}
