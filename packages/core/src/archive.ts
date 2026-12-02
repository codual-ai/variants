import type { Tree } from "./schema.js";
import { ancestors } from "./tree.js";

/** The variants the archived rounds made. */
export const archivedVariants = (
  rounds: readonly { readonly id: string; readonly variants: readonly string[] }[],
  archived: readonly string[],
): ReadonlySet<string> => {
  const isArchived = new Set(archived);
  return new Set(rounds.filter(({ id }) => isArchived.has(id)).flatMap(({ variants }) => variants));
};

/** The variant, or when it's archived the nearest one up its path that isn't; your current screen never is. */
export function nearestKept(tree: Tree, variant: string, archived: ReadonlySet<string>): string {
  if (!archived.has(variant)) return variant;
  return ancestors(tree, variant).findLast(({ id }) => !archived.has(id))?.id ?? variant;
}
