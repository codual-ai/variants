import type { Ask } from "./types.js";

/** Which Explore round an ask is (1 for the first), or `null` for a Refine ask, which has no round. */
function roundNumber(asks: readonly Ask[], index: number): number | null {
  const ask = asks[index];
  if (ask === undefined || ask.mode === "refine") return null;
  return asks.slice(0, index + 1).filter((each) => each.mode === "explore").length;
}

/** How an ask is named in the tree: "Round 2" for the second Explore ask, "Refine" for a change. */
export function roundLabel(asks: readonly Ask[], index: number): string {
  const round = roundNumber(asks, index);
  return round === null ? "Refine" : `Round ${round}`;
}
