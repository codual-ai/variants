import type { FailureKind } from "./preview-failure.js";

/** How many times, each session, Codual draws a design's failed preview again by itself. */
export const MAX_AUTO_TRIES = 3;
/** How long after a preview fails before Codual may draw it again. */
export const RETRY_WAIT_MS = 20_000;

/** How previews are tried: how long one may take, and the wait before drawing a failed one again. */
export interface PreviewTries {
  budgetMs?: number;
  retryWaitMs?: number;
}

/** A failed preview on the open screen, under the key its line knows it by. */
export interface FailedPreview {
  key: string;
  failure: FailureKind;
}

/** What this session knows of a preview: the automatic tries it has had, and when it last failed. */
export interface RetryRecord {
  tries: number;
  failedAt: number;
}

/** Whether a try first restarts Codual's own simulator: only the last, when trying again alone hasn't helped. */
export type SimulatorBeforeTry = "as is" | "restarted";

export type RetryDecision<T> =
  | { action: "retry"; preview: T; simulator: SimulatorBeforeTry }
  | { action: "wait"; until: number }
  | { action: "none" };

/** Whether a preview has had every automatic try this session, so only Load again draws it. */
export const isOutOfTries = (record: RetryRecord | undefined) => (record?.tries ?? 0) >= MAX_AUTO_TRIES;

/**
 * Which failed preview to draw again now. Only a simulator failure may pass, so only it is retried: at most
 * `MAX_AUTO_TRIES` times, and never sooner than `waitMs` after it last failed. One failed before this session is due
 * at once. The first due in `failed`'s order goes, restarting the simulator first if it is the last try; with none
 * due, the soonest says when to look again.
 */
export function nextRetry<T extends FailedPreview>(
  failed: readonly T[],
  records: ReadonlyMap<string, RetryRecord>,
  now: number,
  waitMs = RETRY_WAIT_MS,
): RetryDecision<T> {
  const retryable = failed.filter(
    ({ key, failure }) => failure === "simulator" && !isOutOfTries(records.get(key)),
  );
  const dueAt = ({ key }: T) => {
    const record = records.get(key);
    return record === undefined ? now : record.failedAt + waitMs;
  };
  const due = retryable.find((preview) => dueAt(preview) <= now);
  if (due !== undefined) {
    const isLastTry = (records.get(due.key)?.tries ?? 0) === MAX_AUTO_TRIES - 1;
    return { action: "retry", preview: due, simulator: isLastTry ? "restarted" : "as is" };
  }
  if (retryable.length === 0) return { action: "none" };
  return { action: "wait", until: Math.min(...retryable.map(dueAt)) };
}
