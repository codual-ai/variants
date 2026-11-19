import { addChild, createTree, type NewVariant, type Tree, type VariantStatus } from "../../src/index.js";

/** A built variant for every platform, on a branch named after its id. */
export function variant(id: string, status: VariantStatus = { state: "built" }): NewVariant {
  return { id, branch: `variance/${id}`, platforms: ["ios", "android", "react-native"], status };
}

/** The app, with `a` under it and `a1` under `a`. */
export function twoLevelTree(): Tree {
  const tree = addChild(createTree(variant("app")), "app", variant("a"));
  return addChild(tree, "a", variant("a1"));
}
