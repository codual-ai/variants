import type { EmptyAsk, SavedAsk } from "./store.js";

/** Why an ask made nothing, in plain words that never say a variant failed. */
const WHY: Readonly<Record<NonNullable<SavedAsk["ended"]>, string>> = {
  stopped: "Stopped before any design was ready.",
  interrupted: "Your agent stopped before any design was ready.",
  exhausted: "Nothing fit what was locked. Unlock something, then send it from the ask box.",
};
// A redo's locks come from its variant, so there's nothing to unlock.
const NO_TAKE = "No new take on this variant fit its locks.";

export function emptyWhy({ ended = "interrupted", quickAsk, unstarted, reply }: EmptyAsk): string {
  if (unstarted !== undefined) return unstarted;
  if (reply !== undefined) return reply;
  return ended === "exhausted" && quickAsk === "redo" ? NO_TAKE : WHY[ended];
}
