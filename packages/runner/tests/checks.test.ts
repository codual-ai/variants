import type { ScreenFacts } from "@codual/variants-fingerprint";
import { describe, expect, it } from "vitest";
import { variantProblems } from "../src/checks.js";
import { agentInstruction } from "../src/index.js";
import { runRequestSchema } from "../src/run-schema.js";
import { SKILL } from "./helpers/agent.js";
import { BASE, factsOf, type Section } from "./helpers/screen.js";

const LABELS = ["Header", "Plans section", "Footer"];
const NEW_LAYOUTS = { concept: false, layout: false, look: true, text: true, journey: true };
const NEW_LOOKS = { concept: false, layout: true, look: false, text: true, journey: true };

/** The screen with its sections named as the Selector names its parts. */
function labeled(sections: readonly Section[]): ScreenFacts {
  const facts = factsOf(sections);
  const children = facts.layout.children.map((node, index) => ({ ...node, label: LABELS[index] }));
  return { ...facts, layout: { ...facts.layout, children } };
}

const problemsOf = (sections: readonly Section[], keep = NEW_LAYOUTS) =>
  variantProblems({
    keep,
    base: labeled(BASE),
    candidate: labeled(sections),
    earlier: [],
    mode: "explore",
  });

describe("rejection reasons", () => {
  it("says which part changed when a variant is too close, and what else could change", () => {
    const relaid = BASE.map((section, index) =>
      index === 1 ? { ...section, kind: "grid" as const } : section,
    );
    expect(problemsOf(relaid)).toEqual([
      'Too close to the variant it started from: only the layout of "Plans section" changed. Change one more thing: the ' +
        'order of sections, how "Header" is laid out, how "Footer" is laid out or the spacing.',
    ]);
  });

  it("says when nothing a variant changed counts, with a change Keep leaves free", () => {
    expect(problemsOf(BASE, NEW_LOOKS)).toEqual([
      "Too close to the variant it started from: it doesn't change anything that isn't fixed. Change at least 2 things: the colors, the type " +
        "styles, the fonts or the corner radii.",
    ]);
  });

  it("doesn't offer a change already made, and keeps a part's hints inside the part", () => {
    const recolored = BASE.map((section) => ({ ...section, color: "#ff0000" }));
    expect(problemsOf(recolored, NEW_LOOKS)).toEqual([
      "Too close to the variant it started from: only the colors changed. Change one more thing: the type styles, the fonts " +
        "or the corner radii.",
    ]);
    const relaid = BASE.map((section, index) =>
      index === 1 ? { ...section, kind: "grid" as const } : section,
    );
    const part = { file: "src/screen.tsx", line: 1, start: 0, end: 1000 };
    const [problem] = variantProblems({
      keep: NEW_LAYOUTS,
      base: labeled(BASE),
      candidate: labeled(relaid),
      earlier: [],
      part,
      mode: "explore",
    });
    expect(problem).toBe(
      'Too close to the variant it started from: only the layout of "Plans section" changed. Change one more thing: how ' +
        "the selected part arranges what's in it or the spacing.",
    );
  });

  it("says which fixed aspect a variant changed, and to change it back", () => {
    const recolored = BASE.map((section, index) =>
      index === 0 ? { ...section, color: "#ff0000" } : section,
    );
    expect(problemsOf(recolored, NEW_LAYOUTS)).toContainEqual(
      "Colors & type is fixed, but this variant changes it: the colors #111111 → #ff0000 (written in place). Change " +
        "it back.",
    );
  });

  it("asks a fix only to keep what's fixed: it may leave every aspect as it was", () => {
    const keepAll = { concept: true, layout: true, look: true, text: true, journey: true };
    const fix = (sections: readonly Section[]) =>
      variantProblems({
        keep: keepAll,
        base: labeled(BASE),
        candidate: labeled(sections),
        earlier: [],
        mode: "fix",
      });
    expect(fix(BASE)).toEqual([]);
    const recolored = BASE.map((section, index) =>
      index === 0 ? { ...section, color: "#ff0000" } : section,
    );
    expect(fix(recolored)).toEqual([expect.stringMatching(/^Colors & type is fixed/)]);
  });
});

describe("a fix's instruction", () => {
  it("tells the agent the ask is the crash, and to keep the design as it is", () => {
    const request = {
      repo: "/app",
      baseCommit: "abc",
      platform: "ios",
      selection: { kind: "screen", screen: "home" },
      ask: "The app crashed: SIGABRT.",
      keep: { concept: true, layout: true, look: true, text: true, journey: true },
      mode: "fix",
      count: 1,
    } as const;
    const told = agentInstruction(request, SKILL);
    expect(told).toContain(
      "The ask is the compiler's errors, or what was read of the crash: where it crashed, the app's own frames",
    );
    expect(told).toContain("keep everything anyone would see exactly as it is");
    expect(told).not.toMatch(/\bchange|new (?:bet|concept|design)|differ/i);
    expect(told).not.toContain("list_tree");
    expect(agentInstruction({ ...request, mode: "refine" }, SKILL)).not.toContain("You are fixing a design");
  });
});

describe("how long an ask may be", () => {
  const request = {
    repo: "/app",
    baseCommit: "abc",
    platform: "ios",
    selection: { kind: "screen", screen: "home" },
    keep: { concept: true, layout: true, look: true, text: true, journey: true },
    count: 1,
  } as const;
  const isValid = (mode: "fix" | "refine", length: number) =>
    runRequestSchema.safeParse({ ...request, mode, ask: "x".repeat(length) }).success;

  it("lets a fix carry a whole crash summary, and keeps any other ask short", () => {
    expect([isValid("fix", 4_000), isValid("fix", 4_001)]).toEqual([true, false]);
    expect([isValid("refine", 2_000), isValid("refine", 2_001)]).toEqual([true, false]);
  });
});
