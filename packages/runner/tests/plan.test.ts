import { describe, expect, it } from "vitest";
import { type Plan, planSchema } from "../src/index.js";
import { planProblems } from "../src/plan.js";
import { direction, LAYOUT_PLAN, NEW_LAYOUTS } from "./helpers/runs.js";

const THREE = { keep: NEW_LAYOUTS, count: 3 };
const NEW_LOOKS = {
  keep: { concept: false, layout: true, look: false, text: true, journey: true },
  count: 2,
};

const withDirection = (index: number, replacement: Plan["directions"][number]): Plan => ({
  directions: LAYOUT_PLAN.directions.map((original, at) => (at === index ? replacement : original)),
});

const look = (palette: string, type: string): Plan["directions"][number]["choices"] => [
  { aspect: "look", name: "palette", value: palette },
  { aspect: "look", name: "type", value: type },
];

describe("planning variants", () => {
  it("takes three directions, each its own concept and hierarchy", () => {
    expect(planProblems(LAYOUT_PLAN, THREE)).toEqual([]);
  });

  it("refuses two directions with the same concept, ignoring case and spacing", () => {
    const plan = withDirection(1, { ...LAYOUT_PLAN.directions[1]!, concept: " featured   FIRST " });
    expect(planProblems(plan, THREE)).toEqual([
      '"Cards" and "Tabs" have the same concept; make each its own.',
    ]);
  });

  it("refuses two directions with the same hierarchy, unless Layout is kept", () => {
    const [cards, tabs] = LAYOUT_PLAN.directions;
    const hierarchy = { ...cards!.hierarchy, first: "CARDS", order: "Cards,\tplans, buy" };
    const plan = withDirection(1, { ...tabs!, hierarchy });
    expect(planProblems(plan, THREE)).toEqual([
      '"Cards" and "Tabs" have the same hierarchy; make each its own.',
    ]);
    const dark = direction("Dark", "Night mode", look("dark", "serif"));
    const light = { ...direction("Light", "Daylight", look("light", "mono")), hierarchy: dark.hierarchy };
    expect(planProblems({ directions: [dark, light] }, NEW_LOOKS)).toEqual([]);
  });

  it("refuses a concept an earlier variant of the screen already has", () => {
    expect(planProblems(LAYOUT_PLAN, { ...THREE, earlierConcepts: ["pure stream"] })).toEqual([
      '"Tabs" repeats the concept "Pure stream" of an earlier variant; bet on a new one.',
    ]);
  });

  it("needs a concept, a bet and a full hierarchy with each direction", () => {
    const [first] = LAYOUT_PLAN.directions;
    const { concept: _concept, ...nameless } = first!;
    const { bet: _bet, ...betless } = first!;
    const { hierarchy: _hierarchy, ...flat } = first!;
    const partial = { ...first, hierarchy: { first: "Cards", action: "Buy" } };
    for (const each of [nameless, betless, flat, partial]) {
      expect(planSchema.safeParse({ directions: [each] }).success).toBe(false);
    }
  });

  it("refuses two directions that differ in only one choice, whatever Keep holds", () => {
    const [first] = LAYOUT_PLAN.directions;
    const plan = withDirection(
      1,
      direction("Cards, wider", "Wider cards", [
        first!.choices[0]!,
        { aspect: "layout", name: "Header ", value: "Row" },
      ]),
    );
    expect(planProblems(plan, THREE)).toEqual([
      '"Cards" and "Cards, wider" differ in 1 choice; make them differ in at least 2.',
    ]);
    const looks = {
      directions: [
        direction("Dark", "Night mode", look("dark", "serif")),
        direction("Darker", "Contrast", look("dark", "mono")),
      ],
    };
    expect(planProblems(looks, NEW_LOOKS)).toEqual([
      '"Dark" and "Darker" differ in 1 choice; make them differ in at least 2.',
    ]);
  });

  it("counts a choice one direction leaves out as differing", () => {
    const plan = withDirection(
      1,
      direction("Tabs", "Pure stream", [{ aspect: "layout", name: "plans", value: "tabs" }]),
    );
    expect(planProblems(plan, THREE)).toEqual([]);
  });

  it("refuses a choice that changes a kept aspect", () => {
    const plan = withDirection(
      2,
      direction("Form", "Grouped digest", [
        { aspect: "layout", name: "plans", value: "form" },
        { aspect: "look", name: "palette", value: "dark" },
      ]),
    );
    expect(planProblems(plan, THREE)).toContain('"Form" changes Colors & type, which Keep holds.');
  });

  it("refuses repeated labels and a choice named twice", () => {
    const plan = withDirection(
      1,
      direction("cards", "Pure stream", [
        { aspect: "layout", name: "plans", value: "a" },
        { aspect: "layout", name: "plans", value: "b" },
      ]),
    );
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

  describe("with Concept fixed", () => {
    const SAME_CONCEPT = { keep: { ...NEW_LOOKS.keep, concept: true }, count: 2 };
    const sameIdea = (label: string, concept: string, palette: string, type: string) => ({
      ...direction(label, concept, look(palette, type)),
      hierarchy: { first: "Cards", action: "Buy", order: "Cards, plans, buy" },
    });

    it("takes new designs of the base's concept, sharing its hierarchy", () => {
      const plan = {
        directions: [
          sameIdea("Dark", "featured FIRST", "dark", "serif"),
          sameIdea("Light", "Featured first", "light", "mono"),
        ],
      };
      const rules = { ...SAME_CONCEPT, baseConcept: "Featured first", earlierConcepts: ["Featured first"] };
      expect(planProblems(plan, rules)).toEqual([]);
    });

    it("refuses a direction with another concept than the base's, or than the first without one", () => {
      const plan = {
        directions: [
          sameIdea("Dark", "Night mode", "dark", "serif"),
          sameIdea("Light", "Featured first", "light", "mono"),
        ],
      };
      expect(planProblems(plan, { ...SAME_CONCEPT, baseConcept: "Featured first" })).toEqual([
        '"Dark" has the concept "Night mode", but Concept is fixed; use "Featured first".',
      ]);
      expect(planProblems(plan, SAME_CONCEPT)).toEqual([
        '"Light" has the concept "Featured first", but Concept is fixed; use "Night mode".',
      ]);
    });

    it("takes no choice about the concept itself", () => {
      const choices = [{ aspect: "concept", name: "idea", value: "new" }];
      expect(planSchema.safeParse({ directions: [{ ...LAYOUT_PLAN.directions[0], choices }] }).success).toBe(
        false,
      );
    });
  });
});
