import { ancestors, type Platform, type Tree, type Variant } from "@codual/variants-core/browser";
import type { VariantDetails } from "../types.js";
import { hasPicture } from "../variant-state.js";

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
