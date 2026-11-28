import { treeSchema } from "@codual/variants-core";
import { describe, expect, it } from "vitest";
import { patternLibrary } from "../src/index.js";
import { appRepo, direction, LAYOUT_PLAN, startRun } from "./helpers/runs.js";
import { APP_TOKENS, rootTree } from "./helpers/screen.js";

/** A tree holding the root and the first variant `LAYOUT_PLAN` planned, accepted. */
async function treeWithCards() {
  const { run } = await startRun();
  run.plan(LAYOUT_PLAN);
  const cards = { ...run.tree.variants[1]!, parent: "root", status: { state: "accepted" } as const };
  return { cards, tree: { ...rootTree(), variants: [...rootTree().variants, cards] } };
}

describe("concepts", () => {
  it("saves each direction's concept, bet and hierarchy with its variant", async () => {
    const { tree } = await treeWithCards();
    const saved = treeSchema.parse(JSON.parse(JSON.stringify(tree)));
    expect(saved.variants[1]).toMatchObject({
      label: "Cards",
      concept: "Featured first",
      summary: "Bets on cards.",
      hierarchy: { first: "Cards", action: "Buy", order: "Cards, plans, buy" },
    });
  });

  it("gives a refine the concept it starts from, and lets it keep that concept", async () => {
    const { cards, tree } = await treeWithCards();
    const keep = { concept: false, layout: true, look: true, text: false, journey: true };
    const { run } = await startRun({ mode: "refine", count: 1, keep }, await appRepo(), tree, {
      parent: cards.id,
    });
    expect(run.context()).toMatchObject({
      startsFrom: {
        id: cards.id,
        concept: "Featured first",
        bet: "Bets on cards.",
        hierarchy: cards.hierarchy,
      },
      earlierConcepts: ["Featured first"],
    });
    const refine = direction("Cards, warmer", "Featured first", [
      { aspect: "text", name: "headline", value: "Hi" },
    ]);
    expect(run.plan({ directions: [refine] })).toEqual({ ok: true });
  });

  it("keeps the base's concept with Concept fixed, saving each design note as the variant's summary", async () => {
    const { cards, tree } = await treeWithCards();
    const keep = { concept: true, layout: false, look: false, text: true, journey: true };
    const { run } = await startRun({ count: 2, keep }, await appRepo(), tree, { parent: cards.id });
    const palette = (value: string) => [
      { aspect: "look" as const, name: "palette", value },
      { aspect: "layout" as const, name: "plans", value },
    ];
    const dark = { ...direction("Dark", "Featured first", palette("dark")), bet: "Dark cards, same promise" };
    const light = direction("Light", "Featured first", palette("light"));
    expect(run.plan({ directions: [dark, { ...light, bet: " bets on CARDS. " }] })).toEqual({
      ok: false,
      problems: [
        expect.stringMatching(/^"Light" repeats the bet it starts from; say what its design changes/),
      ],
    });
    expect(run.plan({ directions: [dark, light] })).toEqual({ ok: true });
    expect(run.variants.map(({ concept, summary }) => ({ concept, summary }))).toEqual([
      { concept: "Featured first", summary: "Dark cards, same promise" },
      { concept: "Featured first", summary: "Bets on light." },
    ]);
  });

  it("refuses an explore that repeats an earlier variant's concept", async () => {
    const { tree } = await treeWithCards();
    const { run } = await startRun({}, await appRepo(), tree);
    expect(run.context().startsFrom).toEqual({
      id: "root",
      label: null,
      concept: null,
      bet: null,
      hierarchy: null,
    });
    const [first, ...rest] = LAYOUT_PLAN.directions;
    const plan = { directions: [{ ...first!, label: "Big cards", concept: "featured  FIRST" }, ...rest] };
    expect(run.plan(plan)).toEqual({
      ok: false,
      problems: [
        '"Big cards" repeats the concept "featured  FIRST" of an earlier variant; bet on a new one.',
      ],
    });
  });

  it("adds a concept source's examples to the context, and none without one", async () => {
    const screens: string[] = [];
    const concepts = {
      examplesFor: async (screen: { name: string }) => {
        screens.push(screen.name);
        return ["Lead with the user's streak."];
      },
    };
    const { run } = await startRun({}, undefined, undefined, { concepts });
    expect(run.context().examples).toEqual(["Lead with the user's streak."]);
    expect(screens).toEqual(["Home"]);
    const { run: plain } = await startRun();
    expect(plain.context().examples).toEqual([]);
  });

  it("gives the agent the app's tokens and the patterns for its kind of screen", async () => {
    const { run } = await startRun({}, undefined, undefined, { concepts: patternLibrary });
    const { tokens, examples } = run.context();
    expect(tokens).toEqual(APP_TOKENS);
    expect(examples).toEqual([
      expect.stringMatching(/^Post feed\. When: /),
      expect.stringMatching(/^Shelves\./),
      expect.stringMatching(/^Today dashboard\./),
    ]);
  });
});
