import type { ShownAsk } from "../shown-asks.js";
import type { Ask } from "../types.js";

/** Why an ask came back short, in plain words that never say a variant failed. */
const SHORT_LINES: Readonly<Record<NonNullable<Ask["ended"]>, string>> = {
  exhausted: "These are the design directions that fit what you’ve locked. Unlock something to explore more.",
  interrupted: "Stopped early. Ask again to continue.",
  stopped: "You stopped this ask. Ready variants are kept.",
};

/** How an ask ended short; nothing for one that came back whole, or still runs. */
export function AskEndLine({ ask: { ended, seconds } }: { readonly ask: ShownAsk }) {
  if (seconds === null || ended === undefined) return null;
  return <p className="shrink-0 text-variants-meta text-muted-foreground">{SHORT_LINES[ended]}</p>;
}
