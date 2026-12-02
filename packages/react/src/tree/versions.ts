import type { ShownAsk } from "../shown-asks.js";

export interface Versions {
  /** The design itself, which its Refines, and theirs, grew from. */
  readonly original: string;
  /** Every variant those Refines made, in the order they were asked. */
  readonly refined: readonly string[];
}

/**
 * The versions of the design `variant` is, or is a version of; `null` when it was never refined. Your current screen,
 * `root`, is no design, so a Refine of it is one of its own, and so is a Refine of an `archived` design.
 */
export function versionsOf(
  variant: string,
  root: string,
  asks: readonly ShownAsk[],
  archived: ReadonlySet<string>,
): Versions | null {
  const designOf = new Map<string, string>();
  for (const ask of asks) {
    if (ask.mode !== "refine" || ask.from === root) continue;
    const design = designOf.get(ask.from) ?? ask.from;
    if (!archived.has(design)) for (const id of ask.variants) designOf.set(id, design);
  }
  const original = designOf.get(variant) ?? variant;
  const refined = [...designOf].filter(([, design]) => design === original).map(([id]) => id);
  return refined.length === 0 ? null : { original, refined };
}
