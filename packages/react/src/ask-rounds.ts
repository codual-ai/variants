import { withoutAreaNote } from "./asks/area-ask.js";
import { QUICK_ASK_NAMES } from "./fixed.js";
import type { ShownAsk } from "./shown-asks.js";
import type { Ask } from "./types.js";

/** How an ask is named everywhere a person sees it: "Round 1.2". */
export const roundLabel = (ask: ShownAsk) => `Round ${ask.place.number}`;

/** What was asked, in words: a quick ask by its name, a typed one as typed. */
export const askText = (ask: Ask) =>
  ask.quickAsk === null ? withoutAreaNote(ask.text) : QUICK_ASK_NAMES[ask.quickAsk];

/** A typed ask in quotes, a chip's ask by its name: “Make it calmer”, or Design directions. */
export const quoted = (text: string, isTyped: boolean) => (isTyped ? `“${text}”` : text);
