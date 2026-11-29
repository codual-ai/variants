import { QUICK_ASKS } from "./fixed.js";
import type { Ask, VariantDetails } from "./types.js";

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

/** What was asked, in words: a quick ask by its name, a typed one as typed. */
export const askText = (ask: Ask) => (ask.quickAsk === null ? ask.text : QUICK_ASKS[ask.quickAsk].text);

/** The name of the variant an ask grew from, such as "Warm glow table" or "Current". */
export const sourceName = (ask: Ask, details: Readonly<Record<string, VariantDetails>>) =>
  details[ask.from]?.name ?? ask.from;

/** A typed ask in quotes, a chip's ask by its name: “Make it calmer”, or Design directions. */
export const quoted = (text: string, isTyped: boolean) => (isTyped ? `“${text}”` : text);
