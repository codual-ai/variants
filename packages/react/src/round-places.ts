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

/** An ask with its round's place. */
export interface PlacedAsk extends Ask {
  readonly place: RoundPlace;
}

/**
 * The asks with their rounds' places, in the order they were asked, Refines included. A place depends only on the asks
 * before it, so adding or losing variants never renumbers a round. A round whose parent isn't among the asks before it
 * is numbered as if it grew from your current screen.
 */
export function withPlaces(asks: readonly Ask[]): readonly PlacedAsk[] {
  const places = new Map<string, RoundPlace>();
  const roundOf = new Map<string, string>();
  const counts = new Map<string | null, number>();
  return asks.map((ask) => {
    const parent = roundOf.get(ask.from) ?? null;
    const above = parent === null ? undefined : places.get(parent);
    const under = above?.level === DEEPEST_LEVEL ? above.under : parent;
    const count = (counts.get(under) ?? 0) + 1;
    counts.set(under, count);
    const holder = under === null ? undefined : places.get(under);
    const place = {
      number: holder === undefined ? `${count}` : `${holder.number}.${count}`,
      level: (holder?.level ?? 0) + 1,
      parent,
      under,
    };
    places.set(ask.id, place);
    for (const id of ask.variants) roundOf.set(id, ask.id);
    return { ...ask, place };
  });
}
