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
 * left-out ones included, so leaving one out renumbers nothing. The queued asks come last, each where its round will be.
 */
export function withoutSkipped(
  asks: readonly Ask[],
  tree: Tree,
  queued: readonly Ask[] = [],
): readonly ShownAsk[] {
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const isQueued = new Set(queued.map(({ id }) => id));
  return withPlaces([...asks, ...queued]).map((ask) => {
    const variants = ask.variants.filter((id) => {
      const state = byId.get(id)?.status.state;
      return state !== undefined && state !== "failed" && state !== "rejected";
    });
    return { ...ask, variants, wanted: ask.count ?? variants.length, isQueued: isQueued.has(ask.id) };
  });
}
