import type { Tree, Variant, VariantStatus } from "./schema.js";

export type NewVariant = Omit<Variant, "parent">;

/** A tree holding only the app as it is, which starts as the current variant. */
export function createTree(root: NewVariant): Tree {
  return { current: root.id, variants: [{ ...root, parent: null }] };
}

/** Returns a new tree with `child` added under `parentId`. Throws if the parent is missing or the id is taken. */
export function addChild(tree: Tree, parentId: string, child: NewVariant): Tree {
  const byId = indexById(tree);
  if (!byId.has(parentId)) throw new Error(`Can't add ${child.id}: there is no variant ${parentId}.`);
  if (byId.has(child.id)) throw new Error(`Can't add ${child.id}: that id is already in the tree.`);
  return { ...tree, variants: [...tree.variants, { ...child, parent: parentId }] };
}

const PICKABLE: ReadonlySet<VariantStatus["state"]> = new Set(["accepted", "built"]);

/** Returns a new tree with `id` as the current variant. Only an accepted or built variant can be picked. */
export function pick(tree: Tree, id: string): Tree {
  const variant = indexById(tree).get(id);
  if (variant === undefined) throw new Error(`Can't pick ${id}: there is no such variant.`);
  if (!PICKABLE.has(variant.status.state)) {
    throw new Error(`Can't pick ${id}: it is ${variant.status.state}, not accepted or built.`);
  }
  return { ...tree, current: id };
}

/** The variants from the root down to the parent of `id`; empty for the root itself. */
export function ancestors(tree: Tree, id: string): readonly Variant[] {
  const byId = indexById(tree);
  const start = byId.get(id);
  if (start === undefined) throw new Error(`There is no variant ${id}.`);
  const path: Variant[] = [];
  const seen = new Set([id]);
  for (let parentId = start.parent; parentId !== null; ) {
    if (seen.has(parentId)) throw new Error(`Variant ${id} has a cycle through ${parentId}.`);
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (parent === undefined) throw new Error(`Variant ${id} has a missing ancestor ${parentId}.`);
    path.push(parent);
    parentId = parent.parent;
  }
  return path.reverse();
}

function indexById(tree: Tree): ReadonlyMap<string, Variant> {
  return new Map(tree.variants.map((variant) => [variant.id, variant]));
}
