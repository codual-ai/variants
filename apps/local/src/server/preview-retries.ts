import type { Preview } from "./previews.js";

/**
 * How long to wait before each new try of a preview that failed; a preview still failing after the last try is shown
 * as missing, with a way to try again.
 */
export const RETRY_DELAYS_MS: readonly number[] = [3_000, 10_000];

/** How long one preview may take in all, waiting for the simulator and every try included. */
export const PREVIEW_BUDGET_MS = 6 * 60_000;

export const TOOK_TOO_LONG = "The simulator took too long";

/** How a preview is tried: the waits before each new try, and how long it may take in all. */
export interface PreviewTries {
  delaysMs?: readonly number[];
  budgetMs?: number;
}

/** What `withinBudget` resolves with once the time runs out. */
export const OUT_OF_TIME = Symbol("out of time");

/** Waits `ms`, or less once `signal` aborts. */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * Runs `work` for at most `budgetMs`: resolves with its result, or with `OUT_OF_TIME` once the time runs out, when
 * the signal `work` is given aborts so it starts nothing further.
 */
export async function withinBudget<T>(
  work: (signal: AbortSignal) => Promise<T>,
  budgetMs = PREVIEW_BUDGET_MS,
): Promise<T | typeof OUT_OF_TIME> {
  const outOfTime = new AbortController();
  const timer = setTimeout(() => outOfTime.abort(), budgetMs);
  const expired = new Promise<typeof OUT_OF_TIME>((resolve) => {
    outOfTime.signal.addEventListener("abort", () => resolve(OUT_OF_TIME), { once: true });
  });
  try {
    return await Promise.race([work(outOfTime.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Draws with `render`, trying again after each delay while it fails for a reason that may pass; resolves with the
 * last try. Once `signal` aborts, no further try starts.
 */
export async function renderWithRetries(
  render: () => Promise<Preview>,
  { delaysMs = RETRY_DELAYS_MS, signal }: { delaysMs?: readonly number[] | undefined; signal: AbortSignal },
): Promise<Preview> {
  let preview = await render();
  for (const delayMs of delaysMs) {
    if (preview.ok || preview.isFinal === true || signal.aborted) return preview;
    await wait(delayMs, signal);
    if (signal.aborted) return preview;
    preview = await render();
  }
  return preview;
}
