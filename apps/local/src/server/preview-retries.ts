import type { Preview } from "./previews.js";

/**
 * How long to wait before each new try of a preview that failed; a preview still failing after the last try is shown
 * as missing, with a way to try again.
 */
export const RETRY_DELAYS_MS: readonly number[] = [3_000, 10_000];

/** How long one preview may take in all, waiting for the simulator and every try included. */
export const PREVIEW_BUDGET_MS = 6 * 60_000;

export const TOOK_TOO_LONG = "The simulator took too long";

export interface PreviewTries {
  delaysMs?: readonly number[];
  budgetMs?: number;
}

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
 * Draws with `render`, trying again after each delay while it fails for a reason that may pass; resolves with the
 * last try, or with `TOOK_TOO_LONG` once the budget runs out. Once it resolves, no further try starts.
 */
export async function renderWithRetries(
  render: () => Promise<Preview>,
  { delaysMs = RETRY_DELAYS_MS, budgetMs = PREVIEW_BUDGET_MS }: PreviewTries = {},
): Promise<Preview> {
  const settled = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outOfTime = new Promise<Preview>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, error: TOOK_TOO_LONG, isFinal: true }), budgetMs);
  });
  try {
    return await Promise.race([tries(render, delaysMs, settled.signal), outOfTime]);
  } finally {
    clearTimeout(timer);
    settled.abort();
  }
}

async function tries(
  render: () => Promise<Preview>,
  delaysMs: readonly number[],
  settled: AbortSignal,
): Promise<Preview> {
  let preview = await render();
  for (const delayMs of delaysMs) {
    if (preview.ok || preview.isFinal === true || settled.aborted) return preview;
    await wait(delayMs, settled);
    if (settled.aborted) return preview;
    preview = await render();
  }
  return preview;
}
