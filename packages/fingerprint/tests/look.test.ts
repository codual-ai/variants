import { describe, expect, it } from "vitest";
import { compare } from "../src/index.js";
import {
  editPart,
  factsFor,
  type Part,
  PLATFORM_NAMES,
  PLATFORMS,
  THEME,
  type Use,
} from "./helpers/paywall.js";
import { paywall, REGION } from "./helpers/paywall-screen.js";

const START_TRIAL = [REGION.actions, 0];

const withUses = (path: readonly number[], uses: readonly Use[]) =>
  editPart(paywall(), path, (part): Part => ({ ...part, uses }));

describe.each(PLATFORM_NAMES)("look on %s", (platform) => {
  const keys = PLATFORMS[platform].keys;
  const base = factsFor(platform, paywall());
  const lookOf = (screen: Part, theme = THEME) => compare(base, factsFor(platform, screen, theme)).look;

  it("is unchanged when every use stays the same", () => {
    expect(lookOf(paywall())).toEqual({ changed: false });
  });

  it("reads a token swapped for one already in use as the first one dropping out", () => {
    expect(lookOf(withUses(START_TRIAL, ["ink", "label", "corner"]))).toEqual({
      changed: true,
      reasons: [`the colors removed ${keys.brand}`],
    });
  });

  it("names both tokens when one replaces another", () => {
    expect(lookOf(withUses(START_TRIAL, ["accent", "label", "corner"]))).toEqual({
      changed: true,
      reasons: [`the colors ${keys.brand} → ${keys.accent}`],
    });
  });

  it("flags a raw value written in place of a token as off the design system", () => {
    const raw: Use = { group: "colors", raw: "#ff0000" };
    expect(lookOf(withUses(START_TRIAL, [raw, "label", "corner"]))).toEqual({
      changed: true,
      reasons: [`the colors ${keys.brand} → #ff0000 (written in place, off the design system)`],
    });
  });

  it("flags a raw value equal to the token it replaces", () => {
    const raw: Use = { group: "colors", raw: THEME.brand };
    expect(lookOf(withUses(START_TRIAL, [raw, "label", "corner"]))).toEqual({
      changed: true,
      reasons: [`the colors ${THEME.brand} written in place of ${keys.brand} (off the design system)`],
    });
  });

  it("flags a raw value equal to a token the screen still uses elsewhere", () => {
    const raw: Use = { group: "colors", raw: THEME.muted };
    const screen = withUses([REGION.footer, 0], [raw]);
    expect(lookOf(screen)).toEqual({
      changed: true,
      reasons: [`the colors ${THEME.muted} written in place of ${keys.muted} (off the design system)`],
    });
  });

  it("reads a theme edit through the token's resolved value", () => {
    expect(lookOf(paywall(), { ...THEME, brand: "#ff3b30" })).toEqual({
      changed: true,
      reasons: [`the colors ${keys.brand} ${THEME.brand} → #ff3b30 (theme edited)`],
    });
  });

  it("covers corner radii, fonts and type styles, leaving spacing to layout", () => {
    const theme = {
      ...THEME,
      corner: 20,
      family: "Geist",
      title: { family: "Inter", size: 40, weight: 900 },
      gap: 8,
    };
    const look = lookOf(paywall(), theme);
    expect(look.changed && look.reasons).toEqual([
      expect.stringMatching(/^the type styles /),
      expect.stringMatching(/^the fonts /),
      expect.stringMatching(/^the corner radii /),
    ]);
  });

  it("ignores where and how often a use appears", () => {
    const reordered = editPart(paywall(), [], (screen) => ({
      ...screen,
      children: [...(screen.children ?? [])].reverse(),
    }));
    const doubled = editPart(paywall(), [REGION.actions], (actions) => ({
      ...actions,
      children: [...(actions.children ?? []), ...(actions.children ?? [])],
    }));
    expect(lookOf(reordered)).toEqual({ changed: false });
    expect(lookOf(doubled)).toEqual({ changed: false });
  });
});

describe("look of typed values", () => {
  const base = factsFor("swiftui", paywall());
  const keys = PLATFORMS.swiftui.keys;

  it("reads a type style changed as look and a spacing changed as layout", () => {
    const variant = factsFor("swiftui", paywall(), {
      ...THEME,
      title: { ...THEME.title, size: 40 },
      gap: 12,
    });
    expect(compare(base, variant)).toMatchObject({
      look: {
        changed: true,
        reasons: [
          `the type styles ${keys.title} Inter, 34 pt, weight 700 → Inter, 40 pt, weight 700 (theme edited)`,
        ],
      },
      layout: { changed: true, reasons: [`the spacing ${keys.gap} 16 → 12 (theme edited)`] },
    });
  });

  it("reads equal type styles as equal, whatever order their fields come in", () => {
    const title = { weight: 700, size: 34, family: "Inter" };
    expect(compare(base, factsFor("swiftui", paywall(), { ...THEME, title })).look).toEqual({
      changed: false,
    });
  });

  it("tells a type style's fields apart however their text reads", () => {
    const variant = factsFor("swiftui", paywall(), {
      ...THEME,
      title: { family: "Inter, 34 pt, weight 700" },
    });
    expect(compare(base, variant).look.changed).toBe(true);
  });

  it("tells an unresolved token from one whose value is the word unresolved", () => {
    const withFont = (value?: string) => {
      const facts = factsFor("swiftui", paywall());
      const use = { token: { key: "theme.display" }, span: { ...facts.layout.span } };
      facts.tokens.fonts.push(value === undefined ? use : { ...use, value });
      return facts;
    };
    expect(compare(withFont(), withFont("unresolved")).look.changed).toBe(true);
  });

  it("compares unresolved tokens by the expression written", () => {
    const unresolved = (key: string) => {
      const facts = factsFor("swiftui", paywall());
      facts.tokens.colors.push({ token: { key }, span: { ...facts.layout.span } });
      return facts;
    };
    expect(compare(unresolved("theme.tintColor"), unresolved("theme.tintColor")).look).toEqual({
      changed: false,
    });
    expect(compare(unresolved("theme.tintColor"), unresolved("theme.accentColor")).look).toEqual({
      changed: true,
      reasons: ["the colors theme.tintColor → theme.accentColor"],
    });
    const resolved = unresolved("theme.tintColor");
    const tint = resolved.tokens.colors.at(-1)!;
    resolved.tokens.colors[resolved.tokens.colors.length - 1] = { ...tint, value: "#5856d6" };
    expect(compare(unresolved("theme.tintColor"), resolved).look).toEqual({
      changed: true,
      reasons: ["the colors theme.tintColor unresolved → #5856d6 (theme edited)"],
    });
  });
});

describe("look between raw values", () => {
  it("reads hex colors written different ways as one color", () => {
    const raw = (value: string): Use => ({ group: "colors", raw: value });
    const base = factsFor("swiftui", withUses(START_TRIAL, [raw("#FFFFFF"), raw("#0a84ff")]));
    const variant = factsFor("swiftui", withUses(START_TRIAL, [raw("#fff"), raw("#0A84FFFF")]));
    expect(compare(base, variant).look).toEqual({ changed: false });
  });

  it("reads a value moved from another file onto the screen", () => {
    const base = factsFor("swiftui", paywall());
    const variant = structuredClone(base);
    const shared = { ...base.layout.span, file: "Shop/Shared/Badge.swift" };
    base.tokens.colors.push({ token: { key: "accent" }, value: THEME.accent, span: shared });
    variant.tokens.colors.push({
      token: { key: "accent" },
      value: THEME.accent,
      span: { ...base.layout.span },
    });
    expect(compare(base, variant).look).toEqual({
      changed: true,
      reasons: ["the colors used in new places"],
    });
  });

  it("reads a value moved between elements it starts exactly at", () => {
    const base = factsFor("swiftui", paywall());
    const [startTrial, restore] = base.layout.children[REGION.actions]!.children;
    const variant = structuredClone(base);
    base.tokens.radii.push({ value: 6, span: { ...startTrial!.span, end: startTrial!.span.start + 1 } });
    variant.tokens.radii.push({ value: 6, span: { ...restore!.span, end: restore!.span.start + 1 } });
    expect(compare(base, variant).look).toEqual({
      changed: true,
      reasons: ["the corner radii used in new places"],
    });
  });

  it("reads spacing moved between elements as layout, not look", () => {
    const base = factsFor("swiftui", paywall());
    const [startTrial, restore] = base.layout.children[REGION.actions]!.children;
    const variant = structuredClone(base);
    base.tokens.spacing.push({ value: 6, span: { ...startTrial!.span, end: startTrial!.span.start + 1 } });
    variant.tokens.spacing.push({ value: 6, span: { ...restore!.span, end: restore!.span.start + 1 } });
    expect(compare(base, variant)).toMatchObject({
      layout: { changed: true, reasons: ["the spacing used in new places"] },
      look: { changed: false },
    });
  });

  it("ignores an element's modifiers being reordered", () => {
    const base = factsFor("swiftui", withUses(START_TRIAL, ["brand", "surface", "label"]));
    const variant = factsFor("swiftui", withUses(START_TRIAL, ["surface", "label", "brand"]));
    expect(compare(base, variant).look).toEqual({ changed: false });
  });

  it("reads colors swapped between places when the layout is the same", () => {
    const screen = editPart(
      withUses(START_TRIAL, ["ink", "label", "corner"]),
      [REGION.header, 1],
      (title) => ({
        ...title,
        uses: ["brand", "title"],
      }),
    );
    const base = factsFor("compose", paywall());
    expect(compare(base, factsFor("compose", screen)).look).toEqual({
      changed: true,
      reasons: ["the colors used in new places"],
    });
  });

  it("reads every value a token resolves to", () => {
    const base = factsFor("swiftui", paywall());
    const variant = structuredClone(base);
    base.tokens.colors.push({ ...base.tokens.colors[0]!, value: "#f2f2f7" });
    variant.tokens.colors.push({ ...variant.tokens.colors[0]!, value: "#1c1c1e" });
    const look = compare(base, variant).look;
    expect(look.changed && look.reasons).toEqual([
      `the colors surface #f2f2f7, ${THEME.surface} → #1c1c1e, ${THEME.surface} (theme edited)`,
    ]);
  });

  it("notes a raw value replacing another as written in place", () => {
    const raw = (value: number): Use => ({ group: "radii", raw: value });
    const base = factsFor("swiftui", withUses(START_TRIAL, ["brand", "label", raw(8)]));
    const variant = factsFor("swiftui", withUses(START_TRIAL, ["brand", "label", raw(4)]));
    expect(compare(base, variant).look).toEqual({
      changed: true,
      reasons: ["the corner radii 8 → 4 (written in place)"],
    });
  });

  it("tells a token's themes apart", () => {
    const base = factsFor("swiftui", paywall());
    const dark = structuredClone(base);
    for (const use of dark.tokens.colors) if (use.token !== undefined) use.token.theme = "dark";
    const look = compare(base, dark).look;
    expect(look.changed && look.reasons[0]).toBe("the colors surface → surface (dark)");
  });
});
