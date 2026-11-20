import type { Selection } from "@variance/core/browser";
import type { Ask, Region } from "./types.js";

/** Which Explore round an ask is (1 for the first), or `null` for a Refine ask, which has no round. */
export function roundNumber(asks: readonly Ask[], index: number): number | null {
  const ask = asks[index];
  if (ask === undefined || ask.mode === "refine") return null;
  return asks.slice(0, index + 1).filter((each) => each.mode === "explore").length;
}

/** How an ask is named in the tree: "R2" for the second Explore ask, "Refine" for a change. */
export function roundLabel(asks: readonly Ask[], index: number): string {
  const round = roundNumber(asks, index);
  return round === null ? "Refine" : `R${round}`;
}

/** What an ask changed, in words: "Whole screen", "Whole flow", or the part's name from the screen's regions. */
export function scopeOf(selection: Selection, regions: readonly Region[]): string {
  if (selection.kind === "screen") return "Whole screen";
  if (selection.kind === "flow") return "Whole flow";
  return regions.find((region) => region.id === selection.part)?.label ?? selection.part;
}
