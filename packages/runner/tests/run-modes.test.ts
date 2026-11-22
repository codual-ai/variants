import { describe, expect, it } from "vitest";
import type { Plan } from "../src/index.js";
import { tempRepo } from "./helpers/repo.js";
import { LAYOUT_PLAN, LAYOUTS, startRun, writeScreen, writeVariant } from "./helpers/runs.js";
import { BASE, factsOf, SCREEN_FILE, type Section } from "./helpers/screen.js";

describe("explore and refine", () => {
  it("explores one new direction, held to Explore's checks rather than a refine's", async () => {
    const { run } = await startRun({ count: 1 });
    expect(run.context()).toMatchObject({ mode: "explore", count: 1 });
    expect(run.plan({ directions: LAYOUT_PLAN.directions.slice(0, 1) })).toEqual({ ok: true });
    await writeScreen(
      run,
      1,
      BASE.map((section, index) => (index === 0 ? { ...section, kind: "grid" } : section)),
    );
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringMatching(/^Too close to the current design/)],
    });
    await writeScreen(run, 1, LAYOUTS[1]);
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it("refuses a refine of more than one variant", async () => {
    await expect(startRun({ mode: "refine", count: 2 })).rejects.toThrow("A refine makes 1 variant.");
  });
});

describe("the number of variants", () => {
  it("makes as many variants as the run asks for, and no more", async () => {
    const { run } = await startRun({ count: 2 });
    expect(run.tree.variants.filter((variant) => variant.parent === "root")).toHaveLength(2);
    expect(run.context().count).toBe(2);
    expect(run.plan(LAYOUT_PLAN)).toEqual({
      ok: false,
      problems: ["Plan exactly 2 directions, one per variant."],
    });
    await expect(run.submit(3)).rejects.toThrow("There is no variant 3.");
  });

  it("refines with one variant that changes a single word, when Text isn't fixed", async () => {
    const { run } = await startRun({
      mode: "refine",
      count: 1,
      keep: { layout: true, look: true, text: false, journey: true },
    });
    const refine: Plan["directions"][number] = {
      label: "Warmer",
      reason: "Bets on warmer.",
      choices: [{ aspect: "text", name: "headline", value: "Hello" }],
    };
    expect(run.plan({ directions: [refine] })).toEqual({ ok: true });
    await writeScreen(
      run,
      1,
      BASE.map((section, index) => (index === 0 ? { ...section, text: "Hello" } : section)),
    );
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it("rejects a refine that changes nothing, and still holds Keep", async () => {
    const { run } = await startRun({
      mode: "refine",
      count: 1,
      keep: { layout: true, look: true, text: false, journey: true },
    });
    run.plan({
      directions: [
        {
          label: "Warmer",
          reason: "Bets on warmer.",
          choices: [{ aspect: "text", name: "headline", value: "Hi" }],
        },
      ],
    });
    const sameFacts = `export default ${JSON.stringify(factsOf(BASE), null, 2)};\n`;
    await writeVariant(run, 1, { [SCREEN_FILE]: sameFacts });
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("the same as the variant it refines")],
    });
    await writeScreen(
      run,
      1,
      BASE.map((section) => ({ ...section, color: "#ff0000" })),
    );
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringMatching(/^Colors & type is fixed/)],
    });
  });

  it("refuses more variants than a run can make", async () => {
    await expect(startRun({ count: 6 })).rejects.toThrow();
  });
});

describe("a screen whose layout couldn't be read", () => {
  const STOPPED_AT = { file: SCREEN_FILE, line: 120, start: 0, end: 0 };

  it("accepts a new look with the layout held, and says the layout wasn't checked", async () => {
    const unread = (sections: readonly Section[]) =>
      `export default ${JSON.stringify({ ...factsOf(sections), layoutUnavailable: STOPPED_AT })};\n`;
    const app = await tempRepo({ [SCREEN_FILE]: unread(BASE), "package.json": "{}\n" });
    const keep = { layout: true, look: false, text: true, journey: true };
    const { run } = await startRun({ mode: "refine", count: 1, keep }, app);
    run.plan({
      directions: [
        {
          label: "Red",
          reason: "Bets on red.",
          choices: [{ aspect: "look", name: "palette", value: "red" }],
        },
      ],
    });
    await writeVariant(run, 1, {
      [SCREEN_FILE]: unread(BASE.map((section) => ({ ...section, color: "#ff0000" }))),
    });
    expect(await run.submit(1)).toEqual({
      accepted: true,
      note: "Variance can't read this screen's layout yet (screen.tsx line 120), so its layout wasn't checked.",
    });
  });

  it("rejects a part's variant whose layout can't be read, since the rest can't be checked", async () => {
    const part = { kind: "part", screen: "home", part: "root/1" } as const;
    const { run } = await startRun({
      selection: part,
      keep: { layout: false, look: false, text: false, journey: true },
    });
    run.plan(LAYOUT_PLAN);
    const unread = {
      ...factsOf(BASE.map((section) => ({ ...section, text: "Changed" }))),
      layoutUnavailable: STOPPED_AT,
    };
    await writeVariant(run, 1, { [SCREEN_FILE]: `export default ${JSON.stringify(unread)};\n` });
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("couldn't read the variant's layout")],
    });
  });
});
