import type { Keep } from "@codual/variants-core";
import { describe, expect, it } from "vitest";
import { agentInstruction } from "../src/index.js";
import type { Direction } from "../src/plan.js";
import { SKILL } from "./helpers/agent.js";
import { appRepo, direction, startRun, writeScreen } from "./helpers/runs.js";
import { BASE, rootTree } from "./helpers/screen.js";

const KEEP: Keep = { concept: true, layout: false, look: false, text: true, journey: true };
const CARDS = {
  id: "run/1",
  parent: "root",
  branch: "variants/run/1",
  label: "Cards",
  concept: "Featured first",
  summary: "Shows the featured plan first.",
  hierarchy: { first: "Featured plan", action: "Buy", order: "Featured plan, plans, buy" },
  platforms: ["react-native" as const],
  status: { state: "accepted" as const },
};

const choices = (count: number): Direction["choices"] =>
  Array.from({ length: count }, (_, index) => ({ aspect: "layout", name: `choice ${index}`, value: "new" }));

/** A direction that stays near Cards: its concept, its first element, two choices. */
const near = (change: Partial<Direction> = {}): Direction => ({
  ...direction("Cards, wider", "Featured first", choices(2)),
  hierarchy: { ...CARDS.hierarchy, first: " featured PLAN " },
  ...change,
});

async function startRedo(tree = { ...rootTree(), variants: [...rootTree().variants, CARDS] }) {
  const request = { mode: "redo", count: 1, keep: KEEP, ask: "Make the plans calmer" } as const;
  return (await startRun(request, await appRepo(), tree, { parent: CARDS.id })).run;
}

describe("a redo", () => {
  it("gives its agent the design it redoes, the ask that made it, and what staying near it means", async () => {
    const run = await startRedo();
    expect(run.context()).toMatchObject({
      mode: "redo",
      count: 1,
      ask: "Make the plans calmer",
      keep: KEEP,
      startsFrom: { concept: "Featured first", hierarchy: CARDS.hierarchy },
    });
    const told = agentInstruction(run.request, SKILL);
    expect(told).toContain("one more take on the design in startsFrom, which stays as it is");
    expect(told).toContain("it's already answered: don't apply it again");
    expect(told).toContain("Make 2 to 4 things differently");
    expect(told).toContain("all its content, parts and buttons, and where they lead; add and remove nothing");
    expect(agentInstruction({ ...run.request, mode: "refine" }, SKILL)).not.toContain("This ask is a redo");
  });

  it("plans the same concept, the same first element and a few choices, and nothing further away", async () => {
    const run = await startRedo();
    const problemsOf = (change: Partial<Direction>) => run.plan({ directions: [near(change)] });
    expect(problemsOf({ concept: "Remove the risk" })).toMatchObject({
      problems: [expect.stringMatching(/use "Featured first"\.$/)],
    });
    expect(problemsOf({ hierarchy: { ...CARDS.hierarchy, first: "Timeline" } })).toEqual({
      ok: false,
      problems: ['"Cards, wider" puts "Timeline" first; a redo keeps "Featured plan" first.'],
    });
    for (const count of [1, 5])
      expect(problemsOf({ choices: choices(count) })).toMatchObject({
        problems: [expect.stringMatching(/a redo makes 2 to 4\.$/)],
      });
    for (const count of [2, 4]) expect(problemsOf({ choices: choices(count) })).toEqual({ ok: true });
  });

  it("plans by its choices alone when the design's concept and first element were never saved", async () => {
    const { concept: _concept, hierarchy: _hierarchy, ...old } = CARDS;
    const run = await startRedo({ ...rootTree(), variants: [...rootTree().variants, old as typeof CARDS] });
    expect(run.plan({ directions: [near({ concept: "Anything" })] })).toEqual({ ok: true });
  });

  it("accepts only a visibly different take, which still holds its locks", async () => {
    const run = await startRedo();
    run.plan({ directions: [near()] });
    const oneChange = BASE.map((section, index) =>
      index === 0 ? { ...section, kind: "grid" as const } : section,
    );
    await writeScreen(run, 1, oneChange);
    expect(await run.submit(1)).toMatchObject({
      reasons: [expect.stringMatching(/^Too close to the variant it started from/)],
    });
    const twoChanges = oneChange.map((section) => ({ ...section, color: "#ff0000" }));
    await writeScreen(run, 1, twoChanges.slice(0, 2));
    expect(await run.submit(1)).toMatchObject({ reasons: [expect.stringMatching(/^Text is fixed/)] });
    await writeScreen(run, 1, twoChanges);
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it("asks a replacement to redo the same design another way", async () => {
    const run = await startRedo();
    run.plan({ directions: [near()] });
    await writeScreen(run, 1, BASE.slice(0, 2));
    await run.submit(1);
    await run.submit(1);
    expect(await run.submit(1)).toMatchObject({
      replacement: { next: expect.stringContaining("one direction that redoes the same design another way") },
    });
  });

  it("makes one variant, and holds the design direction and the journey", async () => {
    const redo = { mode: "redo", count: 1, keep: KEEP } as const;
    await expect(startRun({ ...redo, count: 2 })).rejects.toThrow("makes 1 variant");
    for (const aspect of ["concept", "journey"] as const)
      await expect(startRun({ ...redo, keep: { ...KEEP, [aspect]: false } })).rejects.toThrow(
        "A redo holds the design direction and the user journey.",
      );
  });
});
