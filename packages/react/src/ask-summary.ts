import { DESIGN_ASPECTS, type Keep, type Selection } from "@variance/core/browser";
import { ASPECTS, fixedAspects, freeAspects } from "./fixed.js";
import type { Region } from "./types.js";

/** "blocked" when a whole screen or flow is asked about but every aspect of its design is fixed. */
type AskSummary = { readonly kind: "blocked" } | { readonly kind: "ready"; readonly changing: string };

/** What an ask is about, in words: "Whole screen", "Whole flow", or the part's name from the screen's regions. */
export function scopeLabel(selection: Selection, regions: readonly Region[]): string {
  if (selection.kind === "screen") return "Whole screen";
  if (selection.kind === "flow") return "Whole flow";
  return regions.find((region) => region.id === selection.part)?.label ?? selection.part;
}

/** What an ask may change: the selected part, or the whole screen's free aspects. */
export function summarizeAsk(selection: Selection, scope: string, fixed: Keep): AskSummary {
  if (selection.kind === "part") return { kind: "ready", changing: scope };
  // A concept shows only through the design, so it can't change while all of the design is fixed.
  if (DESIGN_ASPECTS.every((aspect) => fixed[aspect])) return { kind: "blocked" };
  const free = freeAspects(fixed).map((aspect) => ASPECTS[aspect].label);
  return { kind: "ready", changing: free.join(", ") };
}

/** The plain-words promise for a finished ask, such as "Your colors, text and journey are unchanged". */
export function fixedReceipt(selection: Selection, fixed: Keep): string | null {
  if (selection.kind === "part") return "The rest of the screen is unchanged";
  const words = fixedAspects(fixed).map((aspect) => ASPECTS[aspect].receipt);
  if (words.length === 0) return null;
  const list = words.length === 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return `Your ${list} ${words.length === 1 ? "is" : "are"} unchanged`;
}
