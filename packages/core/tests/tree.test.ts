import { describe, expect, it } from "vitest";
import { addChild, ancestors, createTree, pick } from "../src/index.js";
import { twoLevelTree, variant } from "./helpers/variants.js";

describe("addChild", () => {
  it("adds the child under its parent without changing the original tree", () => {
    const tree = createTree(variant("app"));
    const grown = addChild(tree, "app", variant("a"));
    expect(grown.variants.map(({ id, parent }) => [id, parent])).toEqual([
      ["app", null],
      ["a", "app"],
    ]);
    expect(tree.variants).toHaveLength(1);
  });

  it("refuses a parent that isn't in the tree", () => {
    expect(() => addChild(createTree(variant("app")), "nope", variant("a"))).toThrow(/no variant nope/);
  });

  it("refuses an id that is already taken", () => {
    expect(() => addChild(twoLevelTree(), "app", variant("a1"))).toThrow(/already in the tree/);
  });
});

describe("pick", () => {
  it("makes a built variant the current one", () => {
    expect(pick(twoLevelTree(), "a1").current).toBe("a1");
  });

  it("makes an accepted variant the current one", () => {
    const tree = addChild(createTree(variant("app")), "app", variant("a", { state: "accepted" }));
    expect(pick(tree, "a").current).toBe("a");
  });

  it.each([
    { state: "drafting" },
    { state: "rejected", reason: "it moved the layout" },
    { state: "failed", reason: "it doesn't build" },
  ] as const)("refuses a variant that is $state", (status) => {
    const tree = addChild(createTree(variant("app")), "app", variant("a", status));
    expect(() => pick(tree, "a")).toThrow(new RegExp(`it is ${status.state}`));
  });

  it("refuses a variant that isn't in the tree", () => {
    expect(() => pick(twoLevelTree(), "nope")).toThrow(/no such variant/);
  });
});

describe("ancestors", () => {
  it("lists the path from the root down to the parent", () => {
    expect(ancestors(twoLevelTree(), "a1").map(({ id }) => id)).toEqual(["app", "a"]);
  });

  it("is empty for the root", () => {
    expect(ancestors(twoLevelTree(), "app")).toEqual([]);
  });

  it("follows only the variant's own branch", () => {
    const tree = addChild(twoLevelTree(), "app", variant("b"));
    expect(ancestors(addChild(tree, "b", variant("b1")), "b1").map(({ id }) => id)).toEqual(["app", "b"]);
  });

  it("refuses a variant that isn't in the tree", () => {
    expect(() => ancestors(twoLevelTree(), "nope")).toThrow(/no variant nope/);
  });

  describe("ancestors on a tree that skipped the schema", () => {
    it("refuses a cycle instead of looping forever", () => {
      const tree = twoLevelTree();
      const looped = {
        ...tree,
        variants: tree.variants.map((v) => (v.id === "app" ? { ...v, parent: "a1" } : v)),
      };
      expect(() => ancestors(looped, "a1")).toThrow(/cycle/);
    });
  });
});
