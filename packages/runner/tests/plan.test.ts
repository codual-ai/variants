import { describe, expect, it } from "vitest";
import { type Plan, planSchema } from "../src/index.js";
import { planProblems } from "../src/plan.js";
import { LAYOUT_PLAN, NEW_LAYOUTS } from "./helpers/runs.js";

const THREE = { keep: NEW_LAYOUTS, count: 3 };

const withDirection = (index: number, direction: Plan["directions"][number]): Plan => ({
  directions: LAYOUT_PLAN.directions.map((original, at) => (at === index ? direction : original)),
});

describe("planning variants", () => {
  it("takes three directions that each differ in two choices", () => {
    expect(planProblems(LAYOUT_PLAN, THREE)).toEqual([]);
  });

  it("refuses two directions that differ in only one choice", () => {
    const [first] = LAYOUT_PLAN.directions;
    const plan = withDirection(1, {
      label: "Cards, wider",
      reason: "Bets on cards, wider.",
      choices: [first!.choices[0]!, { aspect: "layout", name: "Header ", value: "Row" }],
    });
    expect(planProblems(plan, THREE)).toEqual([
      '"Cards" and "Cards, wider" differ in 1 choice; make them differ in at least 2.',
    ]);
  });

  it("counts a choice one direction leaves out as differing", () => {
    const plan = withDirection(1, {
      label: "Tabs",
      reason: "Bets on tabs.",
      choices: [{ aspect: "layout", name: "plans", value: "tabs" }],
    });
    expect(planProblems(plan, THREE)).toEqual([]);
  });

  it("refuses a choice that changes a kept aspect", () => {
    const plan = withDirection(2, {
      label: "Form",
      reason: "Bets on form.",
      choices: [
        { aspect: "layout", name: "plans", value: "form" },
        { aspect: "look", name: "palette", value: "dark" },
      ],
    });
    expect(planProblems(plan, THREE)).toContain('"Form" changes Colors & type, which Keep holds.');
  });

  it("refuses repeated labels and a choice named twice", () => {
    const plan = withDirection(1, {
      label: "cards",
      reason: "Bets on cards.",
      choices: [
        { aspect: "layout", name: "plans", value: "a" },
        { aspect: "layout", name: "plans", value: "b" },
      ],
    });
    expect(planProblems(plan, THREE)).toEqual(
      expect.arrayContaining([
        "Each direction needs its own label.",
        '"cards" names the choice "plans" twice.',
      ]),
    );
  });

  it("refuses a label an earlier variant already has", () => {
    expect(planProblems(LAYOUT_PLAN, { ...THREE, earlierLabels: ["tabs"] })).toEqual([
      '"Tabs" is already an earlier variant\'s label; pick a new one.',
    ]);
  });

  it("takes as many directions as the run asked for, and no unknown fields", () => {
    expect(planProblems({ directions: LAYOUT_PLAN.directions.slice(0, 2) }, THREE)).toEqual([
      "Plan exactly 3 directions, one per variant.",
    ]);
    expect(planSchema.safeParse({ directions: [] }).success).toBe(false);
    expect(planSchema.safeParse({ ...LAYOUT_PLAN, files: ["../x"] }).success).toBe(false);
  });

  it("takes one direction for a refine, with no other direction to differ from", () => {
    const refine = { directions: LAYOUT_PLAN.directions.slice(0, 1) };
    expect(planProblems(refine, { keep: NEW_LAYOUTS, count: 1 })).toEqual([]);
  });
});
