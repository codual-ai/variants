import type { Keep, Selection } from "@codual/variants-core/browser";
import { ASPECTS, fixedAspects, freeAspects } from "./fixed.js";
import type { Region } from "./types.js";

/** What an ask is about, in words: "Whole screen", "Whole flow", or the part's name from the screen's regions. */
export function scopeLabel(selection: Selection, regions: readonly Region[]): string {
  if (selection.kind === "screen") return "Whole screen";
  if (selection.kind === "flow") return "Whole flow";
  return regions.find((region) => region.id === selection.part)?.label ?? selection.part;
}

/** What an ask may change: the selected part, or the whole screen's free aspects. */
export function changingOf(selection: Selection, scope: string, fixed: Keep): string {
  if (selection.kind === "part") return scope;
  return freeAspects(fixed)
    .map((aspect) => ASPECTS[aspect].label)
    .join(", ");
}

/** The plain-words promise for a finished ask, such as "Kept your colors and type, text and journey". */
export function fixedReceipt(selection: Selection, fixed: Keep): string | null {
  if (selection.kind === "part") return "Kept the rest of the screen";
  const words = fixedAspects(fixed).map((aspect) => ASPECTS[aspect].receipt);
  if (words.length === 0) return null;
  const list = words.length === 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return `Kept your ${list}`;
}
