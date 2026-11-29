import type { ScreenElement } from "@codual/variants-render";
import { describe, expect, it } from "vitest";
import { type CodePart, listedRegions, partDrawing, placedRegions } from "../src/server/placed-regions.js";
import { areaName, isGenericName } from "../src/server/region-names.js";

const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const text = (label: string, rect = at(0.1, 0.1, 0.1, 0.05)): ScreenElement => ({
  rect,
  label,
  role: "text",
});

const deck = text("DECK", at(0.1, 0.4, 0.2, 0.05));
const discard = text("DISCARD", at(0.4, 0.4, 0.2, 0.05));
const piles: CodePart = {
  id: "stack/piles",
  label: "Sideways",
  code: 'HStack { Text("DECK"); Text("DISCARD") }',
};
const summary: CodePart = { id: "stack/summary", label: "Round summary", code: 'Text("Round over")' };

describe("naming a part of the screen", () => {
  it("never names a part with a container word from the code", () => {
    for (const name of ["Element", "content", "body", "stack", "VStack", "Main content", "list"]) {
      expect(isGenericName(name)).toBe(true);
    }
    expect(isGenericName("Deck")).toBe(false);
  });

  it("uses the developer's label, or up to two short texts shown inside the area", () => {
    const elements = [deck, discard];
    expect(areaName(at(0, 0.3, 1, 0.2), "Draw pile", elements)).toBe("Draw pile");
    expect(areaName(at(0, 0.3, 1, 0.2), "Element", elements)).toBe("Deck & discard");
    expect(areaName(at(0, 0.3, 0.35, 0.2), undefined, elements)).toBe("Deck");
  });

  it("gives no name when nothing clear is inside", () => {
    const three = [deck, discard, text("SCORE", at(0.7, 0.4, 0.2, 0.05))];
    expect(areaName(at(0, 0.3, 1, 0.2), undefined, three)).toBeUndefined();
    expect(areaName(at(0, 0.8, 1, 0.1), "content", three)).toBeUndefined();
  });
});

describe("placing the screen's parts", () => {
  it("finds the most specific part whose code shows an element's text or identifier", () => {
    const screenPart: CodePart = { id: "root", label: "Game", code: `VStack { ${piles.code} }` };
    expect(partDrawing(deck, [screenPart, piles])).toBe(piles);
    expect(partDrawing({ ...deck, label: "64 left" }, [screenPart, piles])).toBeUndefined();
    expect(partDrawing({ rect: deck.rect, identifier: "Round over", role: "other" }, [summary])).toBe(
      summary,
    );
  });

  it("prefers the part naming an element's identifier over one that only shows its label", () => {
    const checkout: CodePart = {
      id: "checkout",
      label: "Checkout",
      code: 'Button("Buy").accessibilityIdentifier("pay")',
    };
    const price: CodePart = { id: "price", label: "Price", code: 'Text("Buy")' };
    const buy: ScreenElement = { rect: deck.rect, identifier: "pay", label: "Buy", role: "button" };
    expect(partDrawing(buy, [checkout, price])).toBe(checkout);
  });

  it("places a part over the elements its code drew, and makes every other element an area", () => {
    const left = text("64 left", at(0.1, 0.46, 0.2, 0.04));
    expect(placedRegions([piles, summary], [deck, discard, left], "original")).toEqual([
      {
        id: "stack/piles",
        label: "Deck & discard",
        rect: { x: 0.1, y: 0.4, width: expect.closeTo(0.5), height: expect.closeTo(0.05) },
        inCode: true,
      },
      { id: "original:area-3", label: "64 left", rect: left.rect, inCode: false },
    ]);
  });

  it("leaves elements with the same text as areas, since their code can't be told apart", () => {
    const buy = (y: number): ScreenElement => ({ rect: at(0.1, y, 0.2, 0.1), label: "Buy", role: "button" });
    const top: CodePart = { id: "top", label: "Top", code: 'Button("Buy")' };
    const regions = placedRegions([top], [buy(0.1), buy(0.8)], "original");
    expect(regions.map((region) => [region.id, region.inCode])).toEqual([
      ["original:area-1", false],
      ["original:area-2", false],
    ]);
  });

  it("lists the parts when nothing places them, naming generic ones by where they sit", () => {
    const element: CodePart = { id: "stack/element", label: "Element", code: "" };
    expect(placedRegions([summary, element], [], "original")).toEqual(listedRegions([summary, element]));
    expect(listedRegions([summary, element]).map((region) => region.label)).toEqual([
      "Round summary",
      "Middle area",
    ]);
  });
});
