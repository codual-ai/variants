import type { Keep, Selection } from "@codual/variants-core/browser";
import { ASPECTS, fixedAspects } from "./fixed.js";
import type { Region } from "./types.js";

/** What a selected area is called when it has no clear name. */
export const SELECTED_AREA = "Selected area";

/** The selected part's name; `null` when it has no clear one. */
export function partName(
  selection: Extract<Selection, { kind: "part" }>,
  regions: readonly Region[],
): string | null {
  return regions.find((region) => region.id === selection.part)?.label ?? null;
}

/** What an ask is about, in words: "Whole screen", "Whole flow", or the selected part's name. */
export function scopeLabel(selection: Selection, regions: readonly Region[]): string {
  if (selection.kind === "screen") return "Whole screen";
  if (selection.kind === "flow") return "Whole flow";
  return partName(selection, regions) ?? SELECTED_AREA;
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
