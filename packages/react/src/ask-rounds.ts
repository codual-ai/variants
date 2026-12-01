import { QUICK_ASK_NAMES } from "./fixed.js";
import type { ShownAsk } from "./shown-asks.js";
import type { Ask, VariantDetails } from "./types.js";

/** How an ask is named everywhere a person sees it: "Round 1.2", or "Refine" for a new version of a design. */
export const roundLabel = (ask: ShownAsk) => (ask.place === null ? "Refine" : `Round ${ask.place.number}`);

/** What was asked, in words: a quick ask by its name, a typed one as typed. */
export const askText = (ask: Ask) => (ask.quickAsk === null ? ask.text : QUICK_ASK_NAMES[ask.quickAsk]);

/** The name of the variant an ask grew from, such as "Warm glow table" or "Current". */
export const sourceName = (ask: Ask, details: Readonly<Record<string, VariantDetails>>) =>
  details[ask.from]?.name ?? ask.from;

/** A typed ask in quotes, a chip's ask by its name: “Make it calmer”, or Design directions. */
export const quoted = (text: string, isTyped: boolean) => (isTyped ? `“${text}”` : text);
