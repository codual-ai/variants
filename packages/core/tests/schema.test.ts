import { describe, expect, it } from "vitest";
import { selectionSchema, treeSchema, variantSchema } from "../src/index.js";
import { twoLevelTree, variant } from "./helpers/variants.js";

const app = { ...variant("app"), parent: null };

describe("treeSchema", () => {
  it("reads back a tree it wrote", () => {
    const tree = twoLevelTree();
    expect(treeSchema.parse(JSON.parse(JSON.stringify(tree)))).toEqual(tree);
  });

  it("reads back an accepted variant with its label", () => {
    const labeled = { ...variant("a", { state: "accepted" }), parent: "app", label: "Cards" };
    const tree = { current: "app", variants: [app, labeled] };
    expect(treeSchema.parse(JSON.parse(JSON.stringify(tree)))).toEqual(tree);
  });

  it("refuses an empty label", () => {
    expect(variantSchema.safeParse({ ...app, label: "" }).success).toBe(false);
  });

  it("refuses a first variant that has a parent", () => {
    const result = treeSchema.safeParse({ current: "a", variants: [{ ...app, id: "a", parent: "x" }] });
    expect(result.error?.issues[0]?.message).toMatch(/must be the root/);
  });

  it("refuses a child listed before its parent, which is how a cycle would look", () => {
    const tree = {
      current: "app",
      variants: [app, { ...variant("a"), parent: "b" }, { ...variant("b"), parent: "a" }],
    };
    expect(treeSchema.safeParse(tree).error?.issues[0]?.message).toMatch(/must come after its parent/);
  });

  it("refuses a second root", () => {
    const tree = { current: "app", variants: [app, { ...variant("other"), parent: null }] };
    expect(treeSchema.safeParse(tree).error?.issues[0]?.message).toMatch(/only the first has none/);
  });

  it("refuses an id used twice", () => {
    const tree = { current: "app", variants: [app, { ...app, parent: "app" }] };
    expect(treeSchema.safeParse(tree).error?.issues[0]?.message).toMatch(/appears twice/);
  });

  it("refuses a current variant that isn't in the tree", () => {
    expect(treeSchema.safeParse({ current: "gone", variants: [app] }).success).toBe(false);
  });
});

describe("variantSchema", () => {
  it("needs a reason for a failed variant", () => {
    expect(variantSchema.safeParse({ ...app, status: { state: "failed" } }).success).toBe(false);
  });

  it("refuses a repeated platform", () => {
    expect(variantSchema.safeParse({ ...app, platforms: ["ios", "ios"] }).success).toBe(false);
  });

  it("refuses a variant with no platform", () => {
    expect(variantSchema.safeParse({ ...app, platforms: [] }).success).toBe(false);
  });
});

describe("selectionSchema", () => {
  it.each([1, 7])("refuses a flow of %i screens", (count) => {
    const screens = Array.from({ length: count }, (_, index) => `Screen${index}`);
    expect(selectionSchema.safeParse({ kind: "flow", screens }).success).toBe(false);
  });

  it("reads a part of a screen", () => {
    const part = { kind: "part", screen: "Paywall", part: "PlanPicker" };
    expect(selectionSchema.parse(part)).toEqual(part);
  });

  describe("saved trees with unknown fields", () => {
    it("are refused rather than silently trimmed", () => {
      const tree = { ...twoLevelTree(), extra: true };
      expect(treeSchema.safeParse(tree).success).toBe(false);
    });
  });
});
