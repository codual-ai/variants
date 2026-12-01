import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_RETRIES, REPLACEMENT_BUDGET_MS, type Run, type VariantNumber } from "../src/index.js";
import {
  direction,
  LAYOUT_PLAN,
  LAYOUTS,
  startRun,
  statusOf,
  writeScreen,
  writeVariant,
} from "./helpers/runs.js";

/** Writes a file no variant may change, then submits until the variant is rejected for good. */
async function failForGood(run: Run, number: VariantNumber) {
  await writeVariant(run, number, { ".github/workflows/ci.yml": "on: push" });
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) await run.submit(number);
  return run.submit(number);
}

const replacementPlan = (variant: VariantNumber, label: string, concept: string) => ({
  variant,
  directions: [
    direction(label, concept, [
      { aspect: "layout", name: "plans", value: `${label} list` },
      { aspect: "layout", name: "header", value: `${label} top` },
    ]),
  ],
});

describe("replacing a variant rejected for good", () => {
  afterEach(() => vi.restoreAllMocks());

  it("adds a new variant in its place and tells the agent to plan, write and submit it", async () => {
    const { run, events } = await startRun();
    run.plan(LAYOUT_PLAN);
    const result = await failForGood(run, 3);
    expect(result).toMatchObject({
      accepted: false,
      retriesLeft: 0,
      replacement: { variant: 4, folder: "variant-4", next: expect.stringContaining("plan_variants") },
    });
    expect(events).toContainEqual({ type: "replacing", variant: 4, replaces: 3 });
    expect(statusOf(run, 4)).toEqual({ state: "drafting" });
    expect(run.context().variants.map((variant) => variant.folder)).toContain("variant-4");
    expect(run.plan(replacementPlan(4, "Grid", "Side by side"))).toEqual({ ok: true });
    await writeScreen(run, 4, LAYOUTS[3]);
    expect(await run.submit(4)).toEqual({ accepted: true });
    expect(run.variants.map((variant) => variant.label)).toEqual(["Cards", "Tabs", "Form", "Grid"]);
  });

  it("needs a concept unlike the accepted variants' and the one it replaces", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await run.submit(1);
    await failForGood(run, 3);
    for (const taken of ["Featured first", "Grouped digest"]) {
      expect(run.plan(replacementPlan(4, "Grid", taken))).toEqual({
        ok: false,
        problems: [`"Grid" repeats the concept "${taken}" of an earlier variant; bet on a new one.`],
      });
    }
    expect(run.plan(replacementPlan(4, "Form", "Side by side"))).toMatchObject({ ok: false });
    const copy = { ...LAYOUT_PLAN.directions[0]!, label: "Cards again", concept: "Side by side" };
    expect(run.plan({ variant: 4, directions: [copy] })).toEqual({
      ok: false,
      problems: [
        '"Cards" and "Cards again" have the same hierarchy; make each its own.',
        '"Cards" and "Cards again" differ in 0 choices; make them differ in at least 2.',
      ],
    });
    expect(run.plan(replacementPlan(4, "Grid", "Side by side"))).toEqual({ ok: true });
  });

  it("stops at 6 replacements in a run, leaving the last one rejected", async () => {
    const { run, events } = await startRun({ mode: "refine", count: 1 });
    run.plan({ directions: [LAYOUT_PLAN.directions[0]!] });
    for (const number of [1, 2, 3, 4, 5, 6] as const) {
      expect(await failForGood(run, number)).toMatchObject({ replacement: { variant: number + 1 } });
      const next = (number + 1) as VariantNumber;
      expect(run.plan(replacementPlan(next, `Try ${next}`, `Idea ${next}`))).toEqual({ ok: true });
    }
    const last = await failForGood(run, 7);
    expect(last).toMatchObject({ accepted: false, retriesLeft: 0 });
    expect(last).not.toHaveProperty("replacement");
    expect(events.filter((event) => event.type === "replacing")).toHaveLength(6);
    expect(run.variants.every((variant) => variant.status.state === "rejected")).toBe(true);
  });

  it("starts no replacement once the run's 10 minutes are up", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + REPLACEMENT_BUDGET_MS + 1);
    expect(await failForGood(run, 3)).not.toHaveProperty("replacement");
    expect(run.variants).toHaveLength(3);
  });

  it("refuses an unplanned replacement, and plans two waiting replacements one at a time", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await failForGood(run, 2);
    await failForGood(run, 3);
    await writeScreen(run, 4, LAYOUTS[2]);
    await expect(run.submit(4)).rejects.toThrow("Plan variant 4 with plan_variants first.");
    expect(() => run.plan(LAYOUT_PLAN)).toThrow("plan only a replacement");
    expect(run.plan(replacementPlan(5, "Grid", "Side by side"))).toEqual({ ok: true });
    expect(run.plan(replacementPlan(4, "Stack", "One at a time"))).toEqual({ ok: true });
    expect(run.variants.map((variant) => variant.label)).toEqual(["Cards", "Tabs", "Form", "Stack", "Grid"]);
  });

  it("lets a refine's replacement make the same narrow change in its own way", async () => {
    const { run } = await startRun({ mode: "refine", count: 1 });
    const change = (label: string, value: string) => ({
      directions: [direction(label, "Featured first", [{ aspect: "layout", name: "plans", value }])],
    });
    run.plan(change("Warmer", "cards"));
    await failForGood(run, 1);
    expect(run.plan({ ...change("Welcoming", "cards"), variant: 2 })).toEqual({
      ok: false,
      problems: ['"Welcoming" makes the same choices as "Warmer"; change at least one.'],
    });
    expect(run.plan({ ...change("Welcoming", "tiles"), variant: 2 })).toEqual({ ok: true });
  });
});
