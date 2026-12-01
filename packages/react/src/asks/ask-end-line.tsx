import { NO_VARIANTS } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import type { Ask } from "../types.js";

type Ended = NonNullable<Ask["ended"]>;

/** Why an ask came back short, in plain words that never say a variant failed. */
const SHORT_LINES: Readonly<Record<Ended, string>> = {
  exhausted: "These are the design directions that fit what you’ve locked. Unlock something to explore more.",
  interrupted: "Stopped early. Ask again to continue.",
  stopped: "You stopped this ask. Ready variants are kept.",
};

/** The same for one that came back with nothing. */
const EMPTY_LINES: Readonly<Record<Ended, string>> = {
  exhausted: `${NO_VARIANTS} fit what you’ve locked. Unlock something to explore more.`,
  interrupted: `${NO_VARIANTS}: it stopped early. Ask again to continue.`,
  stopped: `${NO_VARIANTS}. You stopped this ask.`,
};

/** How an ask ended short; nothing for one that came back whole, or still runs. */
export function AskEndLine({ ask }: { readonly ask: ShownAsk }) {
  const line = endLine(ask);
  return line === null ? null : <p className="shrink-0 text-variants-meta text-muted-foreground">{line}</p>;
}

function endLine({ ended, seconds, variants }: ShownAsk): string | null {
  if (seconds === null) return null;
  if (variants.length > 0) return ended === undefined ? null : SHORT_LINES[ended];
  return ended === undefined ? NO_VARIANTS : EMPTY_LINES[ended];
}
