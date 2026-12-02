import { MAX_QUEUED, QUEUE_FULL, type Tree } from "@codual/variants-core/browser";
import { type PlacedAsk, withPlaces } from "./round-places.js";
import type { Ask } from "./types.js";

/**
 * An ask as the workspace shows it: only the variants still in it, how many it set out to make, its place, and
 * whether it waits in the queue.
 */
export interface ShownAsk extends PlacedAsk {
  readonly wanted: number;
  readonly isQueued: boolean;
  readonly isArchived: boolean;
}

/** Whether an ask has started and isn't over. */
export const isRunning = (ask: ShownAsk) => ask.seconds === null && !ask.isQueued;

/** How many asks wait in the queue. */
export const queuedCount = (asks: readonly ShownAsk[]) => asks.filter((ask) => ask.isQueued).length;

/** Why no ask can be sent now: the queue is full; `null` when one can. */
export const queueFull = (asks: readonly ShownAsk[]) => (queuedCount(asks) < MAX_QUEUED ? null : QUEUE_FULL);

/**
 * Leaves out the variants the agent couldn't get working; replacements take their place. An ask saved before
 * replacements wanted only the variants it kept, so it never reads as short. Places come from every variant, the
 * left-out ones included, and from every ask, the archived ones included, so neither renumbers anything. The queued
 * asks come last, each where its round will be.
 */
export function withoutSkipped(
  asks: readonly Ask[],
  tree: Tree,
  queued: readonly Ask[] = [],
  archived: readonly string[] = [],
): readonly ShownAsk[] {
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const isQueued = new Set(queued.map(({ id }) => id));
  return withPlaces([...asks, ...queued]).map((ask) => {
    const variants = ask.variants.filter((id) => {
      const state = byId.get(id)?.status.state;
      return state !== undefined && state !== "failed" && state !== "rejected";
    });
    const isArchived = archived.includes(ask.id);
    return {
      ...ask,
      variants,
      wanted: ask.count ?? variants.length,
      isQueued: isQueued.has(ask.id),
      isArchived,
    };
  });
}

/**
 * The rounds the workspace lists: the kept ones, and an archived one only while a kept round grew from it or its row
 * is nested in it, without its designs, so the tree, the path and the thread still reach every kept round.
 */
export function listedAsks(asks: readonly ShownAsk[]): readonly ShownAsk[] {
  const byId = new Map(asks.map((ask) => [ask.id, ask]));
  const holding = new Set<string>();
  const toHold = asks.filter(({ isArchived }) => !isArchived).map(({ id }) => id);
  for (let round = toHold.pop(); round !== undefined; round = toHold.pop()) {
    const place = byId.get(round)?.place;
    for (const above of [place?.under, place?.parent]) {
      if (above == null || holding.has(above)) continue;
      holding.add(above);
      toHold.push(above);
    }
  }
  return asks
    .filter(({ id, isArchived }) => !isArchived || holding.has(id))
    .map((ask) => (ask.isArchived ? { ...ask, variants: [] } : ask));
}
