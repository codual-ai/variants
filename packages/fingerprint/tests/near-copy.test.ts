import type { Keep } from "@codual/variants-core";
import { describe, expect, it } from "vitest";
import { differingChoices, isNearCopy, MAX_MATCHED_SECTIONS, type ScreenFacts } from "../src/index.js";
import { editPart, factsFor, type Part, PLATFORM_NAMES, THEME } from "./helpers/paywall.js";
import { paywall, REGION } from "./helpers/paywall-screen.js";

const VARY_ALL: Keep = { concept: false, layout: false, look: false, text: false, journey: false };
const NEW_LOOKS: Keep = { concept: false, layout: true, look: false, text: true, journey: true };
const NEW_LAYOUTS: Keep = { concept: false, layout: false, look: true, text: true, journey: true };

const withKind = (screen: Part, path: readonly number[], kind: Part["kind"]) =>
  editPart(screen, path, (part) => ({ ...part, kind }));

describe.each(PLATFORM_NAMES)("near copies on %s", (platform) => {
  const facts = (screen: Part, theme = THEME) => factsFor(platform, screen, theme);
  const base = facts(paywall());

  it("rejects a variant that only changes the palette", () => {
    const variant = facts(paywall(), { ...THEME, brand: "#ff3b30", surface: "#000000" });
    expect(differingChoices(base, variant, NEW_LOOKS)).toEqual(["the colors"]);
    expect(isNearCopy(base, variant, NEW_LOOKS)).toBe(true);
  });

  it("tells unresolved tokens apart by key and theme", () => {
    const withAccent = (theme: string) => {
      const facts = factsFor(platform, paywall());
      facts.tokens.colors.push({ token: { key: "accent", theme }, span: { ...facts.layout.span } });
      return facts;
    };
    expect(differingChoices(withAccent("light"), withAccent("dark"), NEW_LOOKS)).toEqual(["the colors"]);
  });

  it("counts new spacing as a layout choice, not a look one", () => {
    const variant = facts(paywall(), { ...THEME, gap: 8 });
    expect(differingChoices(base, variant, NEW_LAYOUTS)).toEqual(["the spacing"]);
    expect(differingChoices(base, variant, NEW_LOOKS)).toEqual([]);
  });

  it("accepts a new palette with new corner radii", () => {
    const variant = facts(paywall(), { ...THEME, brand: "#ff3b30", corner: 24 });
    expect(isNearCopy(base, variant, NEW_LOOKS)).toBe(false);
  });

  it("treats a raw value that looks like the token as the same choice", () => {
    const screen = editPart(paywall(), [REGION.actions, 0], (buy) => ({
      ...buy,
      uses: [{ group: "colors", raw: THEME.brand.toUpperCase() }, "label", "corner"],
    }));
    expect(differingChoices(base, facts(screen), VARY_ALL)).toEqual([]);
  });

  it("counts each section's containers, not the content inside them", () => {
    const newContent = editPart(paywall(), [REGION.header, 0], (): Part => ({ kind: "text", text: "Pro" }));
    expect(differingChoices(base, facts(newContent), { ...VARY_ALL, text: true })).toEqual([]);
    const oneRegion = withKind(paywall(), [REGION.plans], "grid");
    expect(differingChoices(base, facts(oneRegion), VARY_ALL)).toEqual(["the layout of section 2"]);
    const twoRegions = withKind(oneRegion, [REGION.features], "lazy-list");
    expect(isNearCopy(base, facts(twoRegions), VARY_ALL)).toBe(false);
  });

  it("looks through a wrapper holding the sections", () => {
    const wrapped = (screen: Part) =>
      editPart(screen, [], (root) => ({
        ...root,
        children: [{ kind: "stack-v", children: root.children ?? [] }],
      }));
    const relaid = withKind(
      withKind(withKind(paywall(), [REGION.plans], "grid"), [REGION.features], "lazy-list"),
      [REGION.footer],
      "stack-v",
    );
    expect(differingChoices(facts(wrapped(paywall())), facts(wrapped(relaid)), NEW_LAYOUTS)).toEqual([
      "the layout of section 2",
      "the layout of section 3",
      "the layout of section 5",
    ]);
  });

  it("counts a section added at the top as one choice", () => {
    const screen = editPart(paywall(), [], (root) => ({
      ...root,
      children: [{ kind: "stack-h", children: [{ kind: "image" }] }, ...(root.children ?? [])],
    }));
    expect(differingChoices(base, facts(screen), NEW_LAYOUTS)).toEqual(["the layout of section 1"]);
    expect(isNearCopy(base, facts(screen), NEW_LAYOUTS)).toBe(true);
  });

  it("counts a section added beside a lone one as one choice", () => {
    const lone: Part = {
      kind: "stack-v",
      children: [{ kind: "stack-h", children: [{ kind: "text", text: "Pro" }] }],
    };
    const two = editPart(lone, [], (root) => ({
      ...root,
      children: [{ kind: "grid" }, ...(root.children ?? [])],
    }));
    expect(differingChoices(facts(lone), facts(two), NEW_LAYOUTS)).toEqual(["the layout of section 1"]);
  });

  it("counts a new view in the outer containers", () => {
    const framed = (ref: string): Part => ({ kind: "view-ref", ref, children: paywall().children ?? [] });
    expect(differingChoices(facts(framed("CardA")), facts(framed("CardB")), NEW_LAYOUTS)).toEqual([
      "the screen's outer layout",
    ]);
  });

  it("matches sections by position past the limit", () => {
    const many = (kinds: readonly Part["kind"][]): Part => ({
      kind: "stack-v",
      children: kinds.map((kind) => ({ kind })),
    });
    const stacks = Array.from({ length: MAX_MATCHED_SECTIONS + 1 }, (): Part["kind"] => "stack-h");
    const shifted: Part["kind"][] = ["grid", ...stacks.slice(1)];
    expect(differingChoices(facts(many(stacks)), facts(many(shifted)), NEW_LAYOUTS)).toEqual([
      "the layout of section 1",
    ]);
  });

  it("leaves out content at the top level", () => {
    const screen = editPart(paywall(), [], (root) => ({
      ...root,
      children: [{ kind: "image" }, ...(root.children ?? []), { kind: "text", text: "Cancel anytime" }],
    }));
    expect(differingChoices(base, facts(screen), NEW_LAYOUTS)).toEqual([]);
    expect(differingChoices(facts(screen), base, NEW_LAYOUTS)).toEqual([]);
  });

  it("counts the outer containers and a removed section", () => {
    const screen = editPart(withKind(paywall(), [], "stack-v"), [], (root) => ({
      ...root,
      children: (root.children ?? []).slice(0, -1),
    }));
    expect(differingChoices(base, facts(screen), NEW_LAYOUTS)).toEqual([
      "the screen's outer layout",
      "section 5 removed",
    ]);
  });

  it("counts each changed string and action target", () => {
    const screen = editPart(paywall(), [REGION.actions, 0], (buy) => ({
      ...buy,
      text: "Subscribe",
      action: "plans",
    }));
    expect(differingChoices(base, facts(screen), VARY_ALL)).toEqual([
      'the text "Start free trial" → "Subscribe"',
      "an action to checkout → an action to plans",
    ]);
  });

  it("only counts the aspects being varied", () => {
    const relaid = withKind(withKind(paywall(), [REGION.plans], "grid"), [REGION.footer], "stack-v");
    expect(isNearCopy(base, facts(relaid), VARY_ALL)).toBe(false);
    expect(isNearCopy(base, facts(relaid), NEW_LOOKS)).toBe(true);
  });
});

describe("naming sections", () => {
  const labelled = (facts: ScreenFacts, labels: readonly string[]): ScreenFacts => ({
    ...facts,
    layout: {
      ...facts.layout,
      children: facts.layout.children.map((child, index) => ({ ...child, label: labels[index] })),
    },
  });
  const labels = ["Header", "Plans section", "Benefits", "Actions", "Footer"];

  it("names a changed or removed section by its part's label", () => {
    const base = labelled(factsFor("react-native", paywall()), labels);
    const relaid = labelled(factsFor("react-native", withKind(paywall(), [REGION.plans], "grid")), labels);
    expect(differingChoices(base, relaid, NEW_LAYOUTS)).toEqual(['the layout of "Plans section"']);
    const fewer = editPart(paywall(), [], (root) => ({
      ...root,
      children: (root.children ?? []).slice(0, -1),
    }));
    const shorter = labelled(factsFor("react-native", fewer), labels);
    expect(differingChoices(base, shorter, NEW_LAYOUTS)).toEqual(['"Footer" removed']);
  });
});

describe("near copies by render", () => {
  const withRender = (facts: ScreenFacts, renderHash: string): ScreenFacts => ({ ...facts, renderHash });
  const base = factsFor("swiftui", paywall());
  const paletteOnly = factsFor("swiftui", paywall(), { ...THEME, brand: "#ff3b30" });
  const twoChoices = factsFor("swiftui", paywall(), { ...THEME, brand: "#ff3b30", corner: 24 });
  const [close, near, far] = ["f0f0f0f0f0f0f0f0", "f0f0f0f0f0f0f0f3", "0f0f0f0f0f0f0f0f"];

  it("rejects one differing choice when the renders look the same", () => {
    expect(isNearCopy(withRender(base, close), withRender(paletteOnly, near), VARY_ALL)).toBe(true);
  });

  it("accepts one differing choice when the renders look different", () => {
    expect(isNearCopy(withRender(base, close), withRender(paletteOnly, far), VARY_ALL)).toBe(false);
  });

  it("accepts two differing choices however alike the renders look", () => {
    expect(isNearCopy(withRender(base, close), withRender(twoChoices, near), VARY_ALL)).toBe(false);
  });
});
