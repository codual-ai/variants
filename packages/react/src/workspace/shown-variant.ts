import { ancestors, type Platform, type Tree, type Variant } from "@codual/variants-core/browser";
import type { VariantDetails } from "../types.js";
import { hasPicture, isSkipped } from "../variant-state.js";

/** The variant itself if it has a real picture, else its nearest ancestor that has one, else the original. */
export function nearestWithPicture(
  tree: Tree,
  details: Readonly<Record<string, VariantDetails>>,
  variant: Variant,
  platform: Platform,
): Variant {
  if (variant.parent === null || hasPicture(details[variant.id], platform)) return variant;
  const line = ancestors(tree, variant.id);
  return line.find((each) => hasPicture(details[each.id], platform)) ?? line.at(-1) ?? variant;
}

/**
 * The variant on the phone, and the base every ask grows from (the current screen until you continue from a
 * variant). A previewed variant later skipped falls back to the base, so its actions are never offered; until one is
 * picked, the phone opens on a real picture, the base's or its nearest ancestor's.
 */
export function shownAndBase(
  tree: Tree,
  details: Readonly<Record<string, VariantDetails>>,
  previewing: string | null,
  platform: Platform,
): { shown: Variant | undefined; base: Variant | undefined } {
  const previewed = tree.variants.find((variant) => variant.id === previewing);
  const current = tree.variants.find((variant) => variant.id === tree.current);
  const remembered = [previewed, current, tree.variants[0]].find(
    (variant) => variant !== undefined && (variant.parent === null || !isSkipped(variant)),
  );
  const shown =
    previewing === null && remembered !== undefined
      ? nearestWithPicture(tree, details, remembered, platform)
      : remembered;
  return { shown, base: current ?? tree.variants[0] };
}
