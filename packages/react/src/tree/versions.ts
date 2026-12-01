import { askText } from "../ask-rounds.js";
import type { Ask } from "../types.js";

/** How a card or version says, for screen readers, that the next ask grows from it. */
export const CONTINUING = ", continuing from this";

/** One Refine of a design: the variant it made, its number (2 for the first), and what was asked. */
export interface Version {
  readonly id: string;
  readonly number: number;
  readonly text: string;
}

export interface Versions {
  /** Each design's Refines, in the order they were asked. */
  readonly of: ReadonlyMap<string, readonly Version[]>;
  /** The design each Refine's variant is a version of. */
  readonly designOf: ReadonlyMap<string, string>;
}

/**
 * Refines as versions (v2, v3) of the design they grew from, wherever in its versions they started. A Refine of the
 * current screen is no design's version, so it keeps a row of its own in the tree.
 */
export function versionsOf(root: string, asks: readonly Ask[]): Versions {
  const of = new Map<string, Version[]>();
  const designOf = new Map<string, string>();
  for (const ask of asks) {
    if (ask.mode !== "refine") continue;
    const design = designOf.get(ask.from) ?? ask.from;
    if (design === root) continue;
    const list = of.get(design) ?? [];
    for (const id of ask.variants) {
      list.push({ id, number: list.length + 2, text: askText(ask) });
      designOf.set(id, design);
    }
    of.set(design, list);
  }
  return { of, designOf };
}

/** Whether an ask has its own row in the tree: every Explore, and a Refine of the current screen. */
export const hasRow = (ask: Ask, root: string, versions: Versions) =>
  ask.mode === "explore" || (versions.designOf.get(ask.from) ?? ask.from) === root;
