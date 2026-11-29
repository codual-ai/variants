import { describe, expect, it } from "vitest";
import { MAX_ELEMENTS, placeElements, readElements } from "../src/screen-elements.js";

const element = (x: number, y: number, width = 40, height = 40) => ({
  frame: { x, y, width, height },
  role: "other" as const,
});

describe("screen elements", () => {
  it("keeps the elements it can read and drops ones too small to point at", () => {
    const read = readElements([
      { ...element(0, 0), label: "Deck", identifier: "deck" },
      element(0, 0, 4, 40),
      { frame: "nowhere", role: "button" },
      { ...element(0, 0), role: "slider" },
    ]);
    expect(read).toEqual([{ ...element(0, 0), label: "Deck", identifier: "deck" }]);
  });

  it("cuts a long label short instead of dropping the element", () => {
    const [paragraph] = readElements([{ ...element(0, 0), label: "a".repeat(500) }]);
    expect(paragraph?.label).toHaveLength(200);
  });

  it("reads nothing from a report that isn't a list, and at most the limit from a long one", () => {
    expect(readElements({ frame: element(0, 0).frame })).toEqual([]);
    expect(readElements(Array.from({ length: MAX_ELEMENTS + 50 }, () => element(0, 0)))).toHaveLength(
      MAX_ELEMENTS,
    );
  });

  it("clips elements to the screenshot and leaves out ones fully off it", () => {
    const placed = placeElements([element(-20, 50, 60, 50), element(500, 0)], 200, 400);
    expect(placed).toEqual([{ role: "other", rect: { x: 0, y: 0.125, width: 0.2, height: 0.125 } }]);
  });
});
