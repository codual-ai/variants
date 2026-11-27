import type { ScreenFacts } from "@codual/variants-fingerprint";
import { describe, expect, it } from "vitest";
import { suggestionsFor } from "../src/server/suggestions.js";

const span = { file: "src/Screen.tsx", line: 1, start: 0, end: 1 };

function facts({
  strings = [],
  list = false,
  actions = 0,
}: {
  strings?: string[];
  list?: boolean;
  actions?: number;
}) {
  const screen: ScreenFacts = {
    tokens: { framework: "react-native", colors: [], typeStyles: [], fonts: [], spacing: [], radii: [] },
    layout: {
      id: "",
      kind: "view-ref",
      span,
      children: [
        {
          id: "stack-v",
          kind: "stack-v",
          span,
          children: list ? [{ id: "stack-v/list", kind: "list", span, children: [] }] : [],
        },
      ],
    },
    strings: strings.map((text) => ({ text, span })),
    journey: { screens: ["s"], actions: Array.from({ length: actions }, () => ({ target: "next" })) },
  };
  return screen;
}

const texts = (name: string, screen: ScreenFacts | undefined) =>
  suggestionsFor({ name, facts: screen }).map((suggestion) => suggestion.text);

describe("suggestions for a screen", () => {
  it("suggests from what the screen shows: its headline, a list, prices and where it leads", () => {
    expect(
      texts("PaywallScreen", facts({ strings: ["Go premium", "$4.99/month"], list: true, actions: 1 })),
    ).toEqual([
      "Rewrite the headline",
      "Try a grid instead of a list",
      "Make the yearly plan stand out",
      "Try a shorter journey",
    ]);
  });

  it("frees only what each suggestion changes", () => {
    const [headline, grid] = suggestionsFor({
      name: "Home",
      facts: facts({ strings: ["Today"], list: true }),
    });
    expect(headline?.fixed).toEqual({ concept: false, layout: true, look: true, text: false, journey: true });
    expect(grid?.fixed).toEqual({ concept: false, layout: false, look: true, text: true, journey: true });
  });

  it("reads plans from the screen's name as a whole word, not inside another", () => {
    expect(texts("PricingScreen", facts({}))).toContain("Make the yearly plan stand out");
    expect(texts("ExplanationScreen", facts({}))).not.toContain("Make the yearly plan stand out");
  });

  it("fills up with the general asks, and offers only those when the code can't be read", () => {
    expect(texts("Home", facts({ strings: ["Today"] }))).toEqual([
      "Rewrite the headline",
      "Try different layouts",
      "Try new colors & type",
      "Try new onboarding journeys",
    ]);
    expect(texts("Home", undefined)).toEqual([
      "Try different layouts",
      "Try new colors & type",
      "Rewrite the headline",
      "Try new onboarding journeys",
    ]);
  });
});
