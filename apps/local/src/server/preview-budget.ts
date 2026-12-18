/** How long one preview may take in all: waiting for the simulator, and building a large app, included. */
export const PREVIEW_BUDGET_MS = 15 * 60_000;

/** What `withinBudget` resolves with once the time runs out. */
export const OUT_OF_TIME = Symbol("out of time");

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
