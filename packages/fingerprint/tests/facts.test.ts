import { describe, expect, it } from "vitest";
import { compare, type LayoutNode, MAX_LAYOUT_DEPTH, screenFactsSchema } from "../src/index.js";
import { factsFor, PLATFORM_NAMES } from "./helpers/paywall.js";
import { paywall } from "./helpers/paywall-screen.js";

describe("screenFactsSchema", () => {
  it.each(PLATFORM_NAMES)("reads the %s paywall's facts", (platform) => {
    const facts = factsFor(platform, paywall());
    expect(screenFactsSchema.parse(JSON.parse(JSON.stringify(facts)))).toEqual(facts);
  });

  it("drops fields Designlane adds that the comparisons don't use", () => {
    const facts = factsFor("swiftui", paywall());
    const sent = { ...facts, layout: { ...facts.layout, call: "ScrollView", modifiers: [".padding"] } };
    expect(screenFactsSchema.parse(sent).layout).toEqual(facts.layout);
  });

  it("reads a token Designlane couldn't resolve, but not a use with neither token nor value", () => {
    const facts = factsFor("swiftui", paywall());
    const withUse = (use: object) => ({ ...facts, tokens: { ...facts.tokens, colors: [use] } });
    const span = facts.layout.span;
    expect(screenFactsSchema.safeParse(withUse({ token: { key: "theme.tintColor" }, span })).success).toBe(
      true,
    );
    expect(screenFactsSchema.safeParse(withUse({ span })).success).toBe(false);
  });

  it("refuses a value of the wrong type for its group", () => {
    const facts = factsFor("compose", paywall());
    const spacing = [{ value: "16", span: facts.layout.span }];
    expect(screenFactsSchema.safeParse({ ...facts, tokens: { ...facts.tokens, spacing } }).success).toBe(
      false,
    );
  });

  it("refuses a layout kind it doesn't know", () => {
    const facts = factsFor("compose", paywall());
    expect(
      screenFactsSchema.safeParse({ ...facts, layout: { ...facts.layout, kind: "carousel" } }).success,
    ).toBe(false);
  });

  it("refuses a render hash that isn't 16 hex digits", () => {
    const facts = factsFor("react-native", paywall());
    expect(screenFactsSchema.safeParse({ ...facts, renderHash: "xyz" }).success).toBe(false);
  });

  it("refuses to compare a layout nested past the limit", () => {
    const facts = factsFor("swiftui", paywall());
    let layout: LayoutNode = facts.layout;
    for (let depth = 0; depth < MAX_LAYOUT_DEPTH; depth++)
      layout = { ...facts.layout, id: `n${depth}`, children: [layout] };
    expect(() => compare(facts, { ...facts, layout })).toThrow(
      `nested deeper than ${MAX_LAYOUT_DEPTH} levels`,
    );
    expect(() => compare(facts, facts)).not.toThrow();
  });
});
