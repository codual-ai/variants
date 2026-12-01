import type { Selection } from "@codual/variants-core/browser";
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

/** What an ask that made nothing says. */
export const NO_VARIANTS = "No variants";
