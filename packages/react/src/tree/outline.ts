import type { ShownAsk } from "../shown-asks.js";

/** The rounds as rows; every list is in the order asked, and `null` stands for your current screen. */
export interface Outline {
  readonly rounds: ReadonlyMap<string, ShownAsk>;
  /** The rows nested under each round; the top rows under `null`. */
  readonly rowsUnder: ReadonlyMap<string | null, readonly string[]>;
  /** The round that made each variant. */
  readonly roundOf: ReadonlyMap<string, string>;
}

export function buildOutline(asks: readonly ShownAsk[]): Outline {
  const rounds = new Map<string, ShownAsk>();
  const rowsUnder = new Map<string | null, string[]>();
  const roundOf = new Map<string, string>();
  for (const ask of asks) {
    const { place } = ask;
    rounds.set(ask.id, ask);
    append(rowsUnder, place.under, ask.id);
    for (const id of ask.variants) roundOf.set(id, ask.id);
  }
  return { rounds, rowsUnder, roundOf };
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

/** Every row nested under one, or every row, as the rows come in the tree. */
export const inTreeOrder = (outline: Outline, under: string | null = null): readonly string[] =>
  (outline.rowsUnder.get(under) ?? []).flatMap((round) => [round, ...inTreeOrder(outline, round)]);

/** Whether a round is listed and not archived. */
export const isKept = ({ rounds }: Outline, round: string) => rounds.get(round)?.isArchived === false;
