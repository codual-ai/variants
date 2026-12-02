import { describe, expect, it } from "vitest";
import { nameDesignBranch, slugify } from "../src/design-branch-name.js";

describe("a design's branch name", () => {
  it.each([
    ["Warm glow, table!", "warm-glow-table"],
    ["  Café  Été ", "café-été"],
    ["run1/2", "run1-2"],
    ["★ ★", "untitled"],
    [`${"long ".repeat(20)}name`, "long-long-long-long-long-long-long-long-long-long"],
  ])("reads %j as %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("goes under design/", () => {
    expect(nameDesignBranch("Warm glow, table!")).toBe("design/warm-glow-table");
  });
});
