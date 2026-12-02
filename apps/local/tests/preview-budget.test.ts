import { afterEach, expect, it, vi } from "vitest";
import { OUT_OF_TIME, withinBudget } from "../src/server/preview-budget.js";

afterEach(() => {
  vi.useRealTimers();
});

it("settles as out of time once the time runs out, and tells the work to start nothing further", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  const settled = withinBudget((given) => {
    signal = given;
    return new Promise(() => {});
  }, 1000);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await settled).toBe(OUT_OF_TIME);
  expect(signal?.aborted).toBe(true);
});
