import { afterEach, describe, expect, it, vi } from "vitest";
import { OUT_OF_TIME, renderWithRetries, withinBudget } from "../src/server/preview-retries.js";
import type { Preview } from "../src/server/previews.js";

const failed: Preview = { ok: false, error: "Another Codual process holds the simulator." };
const drawn: Preview = { ok: true, file: "a.png", seconds: 1, elements: [] };
const signal = new AbortController().signal;

describe("retrying a preview", () => {
  it("tries again after a failure, and stops at the first one that draws", async () => {
    const render = vi.fn<() => Promise<Preview>>().mockResolvedValueOnce(failed).mockResolvedValue(drawn);
    expect(await renderWithRetries(render, { delaysMs: [0, 0, 0], signal })).toBe(drawn);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("gives up after the last try, with that try's failure", async () => {
    const render = vi.fn<() => Promise<Preview>>().mockResolvedValue(failed);
    expect(await renderWithRetries(render, { delaysMs: [0, 0], signal })).toBe(failed);
    expect(render).toHaveBeenCalledTimes(3);
  });

  it("doesn't try again after a failure that is final, such as the simulator staying busy", async () => {
    const busy: Preview = {
      ok: false,
      error: "Another Codual window is using the simulator.",
      isFinal: true,
    };
    const render = vi.fn<() => Promise<Preview>>().mockResolvedValue(busy);
    expect(await renderWithRetries(render, { delaysMs: [0, 0], signal })).toBe(busy);
    expect(render).toHaveBeenCalledTimes(1);
  });

  describe("with a time limit", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("fails a preview that never settles once its time runs out", async () => {
      vi.useFakeTimers();
      const render = vi.fn<() => Promise<Preview>>(() => new Promise(() => {}));
      const settled = withinBudget((signal) => renderWithRetries(render, { signal }), 1000);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await settled).toBe(OUT_OF_TIME);
    });

    it("starts no further try once its time runs out", async () => {
      vi.useFakeTimers();
      const render = vi.fn<() => Promise<Preview>>().mockResolvedValue(failed);
      const settled = withinBudget((signal) => renderWithRetries(render, { delaysMs: [40], signal }), 5);
      await vi.advanceTimersByTimeAsync(5);
      expect(await settled).toBe(OUT_OF_TIME);
      await vi.advanceTimersByTimeAsync(100);
      expect(render).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
