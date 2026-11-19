import { describe, expect, it } from "vitest";
import { type LayoutNode, outsideSelectionChanged } from "../src/index.js";
import { editPart, factsFor, type Part, PLATFORM_NAMES, THEME } from "./helpers/paywall.js";
import { paywall, plan, REGION } from "./helpers/paywall-screen.js";

const PLANS = [REGION.plans];

describe.each(PLATFORM_NAMES)("outside a selected part on %s", (platform) => {
  const base = factsFor(platform, paywall());
  const plans = base.layout.children[REGION.plans]!;
  const outsideOf = (screen: Part, selection = plans.span) =>
    outsideSelectionChanged(base, factsFor(platform, screen), selection);

  it("allows anything inside the part, though everything after it moves", () => {
    const screen = editPart(
      paywall(),
      PLANS,
      (): Part => ({
        kind: "grid",
        uses: [{ group: "colors", raw: "#222222" }],
        children: [plan("Yearly", "$49.99"), plan("Monthly", "$5.99"), plan("Lifetime", "$149")],
      }),
    );
    expect(outsideOf(screen)).toEqual({ changed: false });
  });

  it("finds where a part that grew ends, when it is the last child", () => {
    const lastPlan = plans.children[1]!;
    const screen = editPart(paywall(), [REGION.plans, 1], (row) => ({
      ...row,
      children: [...(row.children ?? []), { kind: "text", text: "Best value" }],
    }));
    expect(outsideOf(screen, lastPlan.span)).toEqual({ changed: false });
  });

  it("follows the whole view when code is added above it", () => {
    const grown = editPart(paywall(), PLANS, (part) => ({
      ...part,
      children: [...(part.children ?? []), plan("Lifetime", "$149")],
    }));
    const variant = structuredClone(factsFor(platform, grown));
    const imports = 600;
    const move = (span: { start: number; end: number }) => {
      span.start += imports;
      span.end += imports;
    };
    const moveTree = (node: LayoutNode) => {
      move(node.span);
      for (const child of node.children) moveTree(child);
    };
    moveTree(variant.layout);
    const { colors, typeStyles, fonts, spacing, radii } = variant.tokens;
    for (const use of [...colors, ...typeStyles, ...fonts, ...spacing, ...radii, ...variant.strings])
      move(use.span);
    for (const action of variant.journey.actions) if (action.span !== undefined) move(action.span);
    expect(outsideSelectionChanged(base, variant, plans.span)).toEqual({ changed: false });
  });

  it("reads hex colors written different ways outside the part as one color", () => {
    const withFooterColor = (value: string) =>
      editPart(paywall(), [REGION.footer, 0], (terms) => ({
        ...terms,
        uses: [{ group: "colors", raw: value }],
      }));
    const variant = factsFor(platform, withFooterColor("#FFF"));
    expect(
      outsideSelectionChanged(factsFor(platform, withFooterColor("#ffffff")), variant, plans.span),
    ).toEqual({
      changed: false,
    });
  });

  it("reports a view swapped around the part", () => {
    const card = (ref: string) =>
      editPart(paywall(), [REGION.plans, 0], (row): Part => ({ ...row, kind: "view-ref", ref }));
    const base = factsFor(platform, card("PlanCard"));
    const row = base.layout.children[REGION.plans]!.children[0]!;
    const result = outsideSelectionChanged(
      base,
      factsFor(platform, card("HeroBanner")),
      row.children[1]!.span,
    );
    expect(result).toEqual({ changed: true, reasons: [`layout: ${row.id} changed outside the selection`] });
  });

  it("allows the part to be removed", () => {
    const screen = editPart(paywall(), [], (root) => ({
      ...root,
      children: (root.children ?? []).filter((_, index) => index !== REGION.plans),
    }));
    expect(outsideOf(screen)).toEqual({ changed: false });
  });

  it("allows a part that is several siblings", () => {
    const header = base.layout.children[REGION.header]!;
    const selection = { ...header.span, end: plans.span.end };
    const screen = editPart(paywall(), [], (root) => ({
      ...root,
      children: [{ kind: "text", text: "Pro" }, ...(root.children ?? []).slice(REGION.features)],
    }));
    expect(outsideOf(screen, selection)).toEqual({ changed: false });
  });

  it("reports each aspect changed after the part", () => {
    const screen = editPart(
      paywall(),
      [REGION.actions, 0],
      (buy): Part => ({
        ...buy,
        kind: "text",
        text: "Buy",
        action: "upsell",
        uses: ["accent"],
      }),
    );
    const changed = outsideOf(editPart(screen, PLANS, (part) => ({ ...part, children: [] })));
    expect(changed).toEqual({
      changed: true,
      reasons: [
        `layout: ${base.layout.children[REGION.actions]!.id} changed outside the selection`,
        "look: colors changed outside the selection",
        "look: type styles changed outside the selection",
        "look: corner radii changed outside the selection",
        "text: strings changed outside the selection",
        "journey: actions outside the selection lead somewhere new",
      ],
    });
  });

  it("reports text added to the region before the part", () => {
    const screen = editPart(paywall(), [REGION.header], (header) => ({
      ...header,
      children: [...(header.children ?? []), { kind: "text", text: "Limited offer" }],
    }));
    expect(outsideOf(screen)).toEqual({
      changed: true,
      reasons: [
        `layout: ${base.layout.children[REGION.header]!.id} changed outside the selection`,
        "text: strings changed outside the selection",
      ],
    });
  });

  it("reports a change before the part", () => {
    const screen = editPart(paywall(), [REGION.header, 1], (title) => ({ ...title, text: "Go Pro" }));
    expect(outsideOf(screen)).toEqual({
      changed: true,
      reasons: ["text: strings changed outside the selection"],
    });
  });

  it("reports a sibling moved across the part", () => {
    const screen = editPart(paywall(), [], (root) => {
      const [header, part, features, ...rest] = root.children ?? [];
      return { ...root, children: [header!, features!, part!, ...rest] };
    });
    expect(outsideOf(screen).changed).toBe(true);
  });

  it("reports a sibling removed outside the part", () => {
    const screen = editPart(paywall(), [], (root) => ({
      ...root,
      children: (root.children ?? []).slice(0, -1),
    }));
    expect(outsideOf(screen).changed).toBe(true);
  });

  it("reports a sibling added ahead of a part deep in the tree", () => {
    const price = plans.children[0]!.children[1]!;
    const screen = editPart(paywall(), [REGION.plans, 0], (row) => ({
      ...row,
      children: [{ kind: "spacer" }, ...(row.children ?? [])],
    }));
    const result = outsideOf(screen, price.span);
    expect(result.changed && result.reasons[0]).toMatch(`layout: ${plans.children[0]!.id}`);
  });

  it("reports a new kind of value used after the part", () => {
    const screen = editPart(paywall(), [REGION.footer, 0], (terms) => ({
      ...terms,
      uses: ["muted", { group: "fonts", raw: "Comic Sans" }],
    }));
    expect(outsideOf(screen)).toEqual({
      changed: true,
      reasons: ["look: fonts changed outside the selection"],
    });
  });

  it("reports a selection the layout doesn't reach", () => {
    const elsewhere = { ...plans.span, file: "Shop/Paywall/PlanCard.swift" };
    expect(outsideOf(paywall(), elsewhere)).toEqual({
      changed: true,
      reasons: ["layout: the selection isn't in the screen's layout"],
    });
  });

  it("reports spacing changed outside the part as layout", () => {
    const screen = editPart(paywall(), [REGION.actions], (actions) => ({
      ...actions,
      uses: [{ group: "spacing", raw: 4 }],
    }));
    expect(outsideOf(screen)).toEqual({
      changed: true,
      reasons: ["layout: spacing changed outside the selection"],
    });
  });

  it("reports a theme edit that reaches outside the part", () => {
    const variant = factsFor(platform, paywall(), { ...THEME, brand: "#ff3b30" });
    expect(outsideSelectionChanged(base, variant, plans.span)).toEqual({
      changed: true,
      reasons: ["look: colors changed outside the selection"],
    });
  });

  it("reports a sibling added between the children around a part", () => {
    const price = plans.children[0]!.children[1]!;
    const screen = editPart(paywall(), PLANS, (part) => {
      const [first, ...rest] = part.children ?? [];
      return { ...part, children: [first!, { kind: "spacer" }, ...rest] };
    });
    const result = outsideOf(screen, price.span);
    expect(result.changed && result.reasons).toEqual([
      `layout: ${plans.id} has other children outside the selection`,
    ]);
  });

  it("reports a sibling slipped in ahead of the part on the same line", () => {
    const row = plans.children[0]!;
    const [name, price] = row.children;
    const variant = structuredClone(base);
    const variantRow = variant.layout.children[REGION.plans]!.children[0]!;
    const copy = { ...name!, id: `${name!.id}-copy`, span: { ...name!.span, start: name!.span.start + 1 } };
    variantRow.children = [name!, copy, price!];
    expect(outsideSelectionChanged(base, variant, price!.span)).toEqual({
      changed: true,
      reasons: [`layout: ${row.id} has other children outside the selection`],
    });
  });

  it("counts a change in another file and the flow's screens as outside", () => {
    const variant = factsFor(platform, paywall());
    const otherFile = { ...plans.span, file: "Shared/Theme" };
    variant.tokens.colors.push({ token: { key: "accent" }, value: "#ff9f0a", span: otherFile });
    variant.journey.screens.push("welcome");
    expect(outsideSelectionChanged(base, variant, plans.span)).toEqual({
      changed: true,
      reasons: ["look: colors changed outside the selection", "journey: the flow's screens changed"],
    });
  });

  it("counts an action without a span as outside", () => {
    const variant = factsFor(platform, paywall());
    const baseWithLink = factsFor(platform, paywall());
    baseWithLink.journey.actions.push({ target: "support" });
    variant.journey.actions.push({ target: "help" });
    expect(outsideSelectionChanged(baseWithLink, variant, plans.span).changed).toBe(true);
  });

  it("allows anything when the whole screen is selected", () => {
    const screen: Part = { kind: "stack-v", children: [{ kind: "text", text: "Hello" }] };
    expect(outsideOf(screen, base.layout.span)).toEqual({ changed: false });
  });
});
