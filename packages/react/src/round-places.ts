import { versionsOf } from "./tree/versions.js";
import type { Ask } from "./types.js";

/** Rounds indent this deep; anything grown further stays in the same list. */
const DEEPEST_LEVEL = 3;

/** Where a round sits in the outline. */
export interface RoundPlace {
  /** "1", "1.1" or "1.1.1". */
  readonly number: string;
  readonly level: number;
  /** The round it grew from; `null` for a round grown from your current screen. */
  readonly parent: string | null;
  /** The round whose row it is nested under: its parent, or the second-level round above it when that is deeper. */
  readonly under: string | null;
}

/**
 * Every round's place, in the order they were asked. A place depends only on the asks before it, and counts asks
 * that failed or were stopped, so adding or losing variants never renumbers a round. A round whose parent isn't
 * among the asks before it is numbered as if it grew from your current screen.
 */
export function roundPlaces(root: string, asks: readonly Ask[]): ReadonlyMap<string, RoundPlace> {
  const versions = versionsOf(root, asks);
  const places = new Map<string, RoundPlace>();
  const roundOf = new Map<string, string>();
  const counts = new Map<string | null, number>();
  for (const ask of asks) {
    const design = versions.designOf.get(ask.from) ?? ask.from;
    const isVersion = ask.mode === "refine" && versions.of.has(design);
    if (isVersion) continue;
    const parent = roundOf.get(design) ?? null;
    const above = parent === null ? undefined : places.get(parent);
    const under = above?.level === DEEPEST_LEVEL ? above.under : parent;
    const count = (counts.get(under) ?? 0) + 1;
    counts.set(under, count);
    const holder = under === null ? undefined : places.get(under);
    places.set(ask.id, {
      number: holder === undefined ? `${count}` : `${holder.number}.${count}`,
      level: (holder?.level ?? 0) + 1,
      parent,
      under,
    });
    for (const id of ask.variants) roundOf.set(id, ask.id);
  }
  return places;
}
