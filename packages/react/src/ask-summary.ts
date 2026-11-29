import type { Keep, Selection } from "@codual/variants-core/browser";
import { ASPECTS, fixedAspects } from "./fixed.js";
import type { Region } from "./types.js";

/** What an ask is about, in words: "Whole screen", "Whole flow", or the part's name from the screen's regions. */
export function scopeLabel(selection: Selection, regions: readonly Region[]): string {
  if (selection.kind === "screen") return "Whole screen";
  if (selection.kind === "flow") return "Whole flow";
  return regions.find((region) => region.id === selection.part)?.label ?? selection.part;
}

/** What an ask changes, in words: "the whole screen", "the whole flow", or the section's name. */
export function changingTarget(selection: Selection, scope: string): string {
  return selection.kind === "part" ? scope : `the ${scope.toLowerCase()}`;
}

/** What Fixed keeps, in words, such as "layout, user journey"; `null` when nothing is fixed. */
export function keepingOf(fixed: Keep): string | null {
  const labels = fixedAspects(fixed).map((aspect) => ASPECTS[aspect].label.toLowerCase());
  return labels.length === 0 ? null : labels.join(", ");
}

/** A count of variants in words: "1 variant", "3 variants". */
export const variantCount = (count: number) => (count === 1 ? "1 variant" : `${count} variants`);

/** The plain-words promise for a finished ask, such as "Kept your colors and type, text and journey". */
export function fixedReceipt(selection: Selection, fixed: Keep): string | null {
  if (selection.kind === "part") return "Kept the rest of the screen";
  const words = fixedAspects(fixed).map((aspect) => ASPECTS[aspect].receipt);
  if (words.length === 0) return null;
  const list = words.length === 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return `Kept your ${list}`;
}
