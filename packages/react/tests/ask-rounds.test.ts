import { describe, expect, it } from "vitest";
import { askText } from "../src/ask-rounds.js";
import { describeArea, type SelectedArea } from "../src/asks/area-ask.js";
import { roundFrom } from "./helpers/rounds.js";

const WHOLE = { kind: "screen", screen: "paywall" } as const;

const areaAt = (x: number): SelectedArea => {
  const rect = { x, y: 0.2, width: 0.5, height: 0.1 };
  return { region: { id: "area", label: null, rect, inCode: false }, rect, src: "paywall.png" };
};

const shown = (text: string) => askText(roundFrom("r", "a1", { text }));

describe("askText", () => {
  it("shows an ask about an area as it was typed, without what's added for the agent", async () => {
    const { text } = await describeArea(
      { text: "Make this\n\neasier", selection: WHOLE },
      areaAt(0.1),
      WHOLE,
    );
    expect(text).toContain("10% from the left");
    expect(shown(text)).toBe("Make this\n\neasier");
    expect(shown(`${text} And bolder`)).toBe("Make this\n\neasier And bolder");
  });

  it("says one area when an ask about another is edited", async () => {
    const first = await describeArea({ text: "Bigger", selection: WHOLE }, areaAt(0.1), WHOLE);
    const { text } = await describeArea(first, areaAt(0.3), WHOLE);
    expect(text).toContain("30% from the left");
    expect(text).not.toContain("10% from the left");
    expect(shown(text)).toBe("Bigger");
  });

  it("leaves any other ask's words alone", () => {
    expect(shown("Bigger\n\nand bolder")).toBe("Bigger\n\nand bolder");
  });
});
