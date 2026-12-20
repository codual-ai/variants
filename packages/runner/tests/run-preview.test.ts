import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunOptions, VariantPreview } from "../src/index.js";
import { PREVIEW_BUDGET_MS } from "../src/preview-review.js";
import { LAYOUT_PLAN, LAYOUTS, startRun, statusOf, writeScreen } from "./helpers/runs.js";
import { BASE, SCREEN_FILE, screenSource } from "./helpers/screen.js";

const PNG = new Uint8Array([137, 80, 78, 71]);

afterEach(() => {
  vi.useRealTimers();
});

async function previewedRun(preview: NonNullable<RunOptions["preview"]>) {
  const started = await startRun({}, undefined, undefined, { preview });
  expect(started.run.plan(LAYOUT_PLAN)).toEqual({ ok: true });
  await writeScreen(started.run, 1, LAYOUTS[1]);
  return started;
}

describe("the agent's look at its variant", () => {
  it("says what the finished variant changed, as last submitted, from the moment it is accepted", async () => {
    const { run } = await previewedRun(async () => ({ png: PNG }));
    const why = () => run.tree.variants.find(({ id }) => id.endsWith("/1"))?.summary;
    const heard: (string | undefined)[] = [];
    run.subscribe((event) => event.type === "accepted" && heard.push(why()));
    await run.submit(1, "The plans sit side by side.");
    expect(why()).toBe(LAYOUT_PLAN.directions[0]?.bet);
    await run.submit(1, "The plans sit side by side, so they're easy to compare.");
    expect(heard).toEqual(["The plans sit side by side, so they're easy to compare."]);
  });

  it("shows the first submit that passes its preview and checklist, then accepts the next without one", async () => {
    const preview = vi.fn(async () => ({ png: PNG }));
    const { run, events } = await previewedRun(preview);
    expect(await run.submit(1)).toEqual({
      accepted: false,
      review: {
        checklist: expect.arrayContaining(["There is one clear main action."]),
        hierarchy: LAYOUT_PLAN.directions[0]?.hierarchy,
        next: expect.stringContaining("submit it again"),
      },
      png: PNG,
    });
    expect(preview).toHaveBeenCalledWith(new Map([[SCREEN_FILE, screenSource(LAYOUTS[1])]]));
    expect(statusOf(run, 1)).toEqual({ state: "drafting" });
    expect(() => run.plan(LAYOUT_PLAN)).toThrow("being submitted");
    expect(await run.submit(1)).toEqual({ accepted: true });
    expect(preview).toHaveBeenCalledTimes(1);
    expect(events.filter((event) => event.type !== "drafting")).toEqual([
      { type: "submitted", variant: 1, attempt: 1 },
      { type: "submitted", variant: 1, attempt: 2 },
      { type: "accepted", variant: 1 },
    ]);
  });

  it("previews only once the checks pass, and the look costs no retry", async () => {
    const { run } = await previewedRun(async () => ({ png: PNG }));
    await writeScreen(run, 1, BASE);
    expect(await run.submit(1)).toMatchObject({ accepted: false, retriesLeft: 2 });
    await writeScreen(run, 1, LAYOUTS[1]);
    expect(await run.submit(1)).toMatchObject({ review: {}, png: PNG });
    await writeScreen(run, 1, BASE);
    expect(await run.submit(1)).toMatchObject({ accepted: false, retriesLeft: 1 });
    await writeScreen(run, 1, LAYOUTS[1]);
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it("passes on why the preview couldn't be drawn, or that it is too large to show", async () => {
    for (const [preview, error] of [
      [{ error: "Cannot find 'Plan' in scope" }, "Cannot find 'Plan' in scope"],
      [{ png: new Uint8Array(4_000_000) }, "The preview is too large to show."],
    ] as const) {
      const { run } = await previewedRun(async () => preview);
      const result = await run.submit(1);
      expect(result).toMatchObject({ accepted: false, review: { error } });
      expect(result).not.toHaveProperty("png");
      expect(await run.submit(1)).toEqual({ accepted: true });
    }
  });

  it("accepts at once, with a note, when no preview is available or drawing it fails", async () => {
    for (const preview of [async () => undefined, async () => Promise.reject(new Error("No simulator."))]) {
      const { run } = await previewedRun(preview);
      expect(await run.submit(1)).toEqual({ accepted: true, note: expect.stringContaining("No preview") });
    }
  });

  it("asks the agent to submit again while the preview renders, then shows it once it is ready", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let draw = (_preview: VariantPreview) => {};
    const slow = new Promise<VariantPreview>((resolve) => (draw = resolve));
    const preview = vi.fn(() => slow);
    const { run } = await previewedRun(preview);
    const waiting = run.submit(1);
    await vi.waitFor(() => expect(preview).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(PREVIEW_BUDGET_MS);
    expect(await waiting).toEqual({ accepted: false, note: expect.stringContaining("still rendering") });
    draw({ png: PNG });
    expect(await run.submit(1)).toMatchObject({ png: PNG });
    expect(preview).toHaveBeenCalledTimes(1);
    await writeScreen(run, 1, BASE);
    expect(await run.submit(1)).toMatchObject({ accepted: false, retriesLeft: 2 });
  });

  it("accepts with a note after waiting on a preview 3 times", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const preview = vi.fn(() => new Promise<VariantPreview>(() => {}));
    const { run } = await previewedRun(preview);
    const results = [];
    for (let wait = 1; wait <= 3; wait++) {
      const submitted = run.submit(1);
      await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
      await vi.advanceTimersByTimeAsync(PREVIEW_BUDGET_MS);
      results.push(await submitted);
    }
    expect(results.map((result) => "note" in result && result.note)).toEqual([
      expect.stringContaining("still rendering"),
      expect.stringContaining("still rendering"),
      expect.stringContaining("No preview"),
    ]);
    expect(results[2]).toMatchObject({ accepted: true });
    expect(preview).toHaveBeenCalledTimes(1);
  });

  it("takes a variant's overlapping submits in turn", async () => {
    let draw = (_preview: VariantPreview) => {};
    const preview = vi.fn(() => new Promise<VariantPreview>((resolve) => (draw = resolve)));
    const { run, events } = await previewedRun(preview);
    const first = run.submit(1);
    const second = run.submit(1);
    await vi.waitFor(() => expect(preview).toHaveBeenCalled());
    expect(events.filter((event) => event.type === "submitted")).toHaveLength(1);
    draw({ png: PNG });
    expect(await first).toMatchObject({ png: PNG });
    expect(await second).toEqual({ accepted: true });
  });

  it("checks other variants while one's preview is drawn", async () => {
    let draw = (_preview: VariantPreview) => {};
    const slow = new Promise<VariantPreview>((resolve) => (draw = resolve));
    const preview = vi.fn<NonNullable<RunOptions["preview"]>>().mockReturnValueOnce(slow);
    preview.mockResolvedValue({ png: PNG });
    const { run } = await previewedRun(preview);
    const first = run.submit(1);
    await writeScreen(run, 2, LAYOUTS[2]);
    expect(await run.submit(2)).toMatchObject({ png: PNG });
    draw({ png: PNG });
    expect(await first).toMatchObject({ png: PNG });
  });
});
