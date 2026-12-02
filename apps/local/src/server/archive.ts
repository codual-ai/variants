import { archivedVariants } from "@codual/variants-core";
import type { ScreenState } from "./store.js";

export const NOT_ARCHIVABLE =
  "A round being made, or one an ask being made or in the queue grows from, can't be archived. Nothing was archived.";
export const FROM_ARCHIVED = "That design is archived. Restore it in Codual Variants, then ask again.";
export const PICK_ARCHIVED = "That design is archived. Restore it in Codual Variants to put it on the phone.";

const BEING_MADE = "Can’t be archived while it’s being made";
const MAKING_FROM = "Can’t be archived while a round from it is being made";
const QUEUED_FROM = "Can’t be archived while an ask from it is in the queue";
const IN_QUEUE = "Can’t be archived while it’s in the queue";

/** The rounds that can't be archived now, and why: one being made or queued, or one a running or queued ask grows from. */
export function notArchivable({ asks, queue }: ScreenState): ReadonlyMap<string, string> {
  const roundOf = new Map(asks.flatMap((ask) => ask.variants.map((id) => [id, ask] as const)));
  const reasons = new Map<string, string>();
  // Once a round has a reason, every round it grew from already has one.
  const markPath = (from: string, why: string) => {
    for (
      let round = roundOf.get(from);
      round !== undefined && !reasons.has(round.id);
      round = roundOf.get(round.from)
    )
      reasons.set(round.id, why);
  };
  const running = asks.filter(({ seconds }) => seconds === null);
  for (const { id } of running) reasons.set(id, BEING_MADE);
  for (const { from } of running) markPath(from, MAKING_FROM);
  for (const { id, from } of queue) {
    reasons.set(id, IN_QUEUE);
    markPath(from, QUEUED_FROM);
  }
  return reasons;
}

/** The screen's archived rounds once these are archived or restored; refuses a round that's gone or can't be archived. */
export function archivedAfter(
  screenState: ScreenState,
  rounds: readonly string[],
  isArchived: boolean,
): string[] {
  const asked = new Set(screenState.asks.map(({ id }) => id));
  if (rounds.some((round) => !asked.has(round))) throw new Error("That round is gone.");
  const changed = new Set(rounds);
  const others = screenState.archived.filter((round) => !changed.has(round));
  if (!isArchived) return others;
  const reasons = notArchivable(screenState);
  if (rounds.some((round) => reasons.has(round))) throw new Error(NOT_ARCHIVABLE);
  return [...others, ...changed];
}

/** Whether a design is in an archived round, which another window or the chat can still ask from or show. */
export const isArchivedDesign = ({ asks, archived }: ScreenState, variant: string) =>
  archivedVariants(asks, archived).has(variant);
