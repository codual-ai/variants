import type { RoundPlace } from "../round-places.js";
import type { ShownAsk } from "../shown-asks.js";
import type { Versions } from "./versions.js";

interface OutlineRound {
  readonly ask: ShownAsk;
  readonly place: RoundPlace;
}

/** The rounds as rows; every list is in the order asked, and `null` stands for your current screen. */
export interface Outline {
  readonly rounds: ReadonlyMap<string, OutlineRound>;
  /** The rows nested under each round; the top rows under `null`. */
  readonly rowsUnder: ReadonlyMap<string | null, readonly string[]>;
  /** The rounds grown from each round itself, however they are nested. */
  readonly childrenOf: ReadonlyMap<string | null, readonly string[]>;
  /** The rounds grown from each design, or one of its versions. */
  readonly grownFrom: ReadonlyMap<string, readonly string[]>;
  /** The round each variant is shown in; a version is shown in its design's round. */
  readonly roundOf: ReadonlyMap<string, string>;
}

export function buildOutline(asks: readonly ShownAsk[], versions: Versions): Outline {
  const rounds = new Map<string, OutlineRound>();
  const rowsUnder = new Map<string | null, string[]>();
  const childrenOf = new Map<string | null, string[]>();
  const grownFrom = new Map<string, string[]>();
  const roundOf = new Map<string, string>();
  for (const ask of asks) {
    const { place } = ask;
    if (place === null) continue;
    rounds.set(ask.id, { ask, place });
    append(rowsUnder, place.under, ask.id);
    append(childrenOf, place.parent, ask.id);
    append(grownFrom, versions.designOf.get(ask.from) ?? ask.from, ask.id);
    for (const id of ask.variants) roundOf.set(id, ask.id);
  }
  for (const [id, design] of versions.designOf) {
    const round = roundOf.get(design);
    if (round !== undefined) roundOf.set(id, round);
  }
  return { rounds, rowsUnder, childrenOf, grownFrom, roundOf };
}

function append<Key>(lists: Map<Key, string[]>, key: Key, round: string) {
  const list = lists.get(key) ?? [];
  list.push(round);
  lists.set(key, list);
}

function chain(outline: Outline, round: string | null, next: "parent" | "under"): readonly string[] {
  const line: string[] = [];
  for (let at = round; at !== null; at = outline.rounds.get(at)?.place[next] ?? null) line.push(at);
  return line;
}

/** A round and every round that led to it, up to one grown from your current screen. */
export const lineage = (outline: Outline, round: string | null) => chain(outline, round, "parent");

/** The rows a round's row is nested in, nearest first. */
export const rowsAbove = (outline: Outline, round: string) => chain(outline, round, "under").slice(1);

/** How many rounds grew from a design, and from those rounds, all the way down. */
export const roundsBelow = (outline: Outline, design: string): number =>
  countWithBelow(outline, outline.grownFrom.get(design));

const countWithBelow = (outline: Outline, rounds: readonly string[] = []): number =>
  rounds.reduce((total, round) => total + 1 + countWithBelow(outline, outline.childrenOf.get(round)), 0);
