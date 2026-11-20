import { describe, expect, it } from "vitest";
import { fileTokensFromDesignlane } from "../src/designlane-tokens.js";

const span = { file: "src/Paywall.tsx", line: 3, start: 10, end: 20 };
const empty = { framework: "react-native", typeStyles: [], fonts: [], spacing: [], radii: [] } as const;

describe("reading Designlane's token uses", () => {
  it("drops a null value and the unresolved flag, so the use reads as unresolved", () => {
    const tokens = fileTokensFromDesignlane({
      ...empty,
      colors: [{ token: { key: "library.tint" }, value: null, unresolved: true, span }],
    });
    expect(tokens.colors).toEqual([{ token: { key: "library.tint" }, span }]);
  });

  it("keeps an app-theme use's value and reference, without the themed flag", () => {
    const tokens = fileTokensFromDesignlane({
      ...empty,
      colors: [{ token: { key: "brand", reference: "colors.brand", themed: true }, value: "#0a84ff", span }],
      typeStyles: [{ token: { key: "title" }, value: null, unresolved: true, span }],
    });
    expect(tokens.colors).toEqual([
      { token: { key: "brand", reference: "colors.brand" }, value: "#0a84ff", span },
    ]);
    expect(tokens.typeStyles).toEqual([{ token: { key: "title" }, span }]);
  });

  it("refuses a use with neither a token nor a value", () => {
    expect(() => fileTokensFromDesignlane({ ...empty, colors: [{ value: null, span }] })).toThrow();
  });
});
