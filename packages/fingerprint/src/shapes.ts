import type { LayoutNode } from "./facts.js";

/**
 * Numbers each distinct subtree shape (a kind, the view a `view-ref` shows, and its children's shapes, in order), so two subtrees have the same
 * shape exactly when their numbers match. `includes` picks which children count; text, styling and ids never do.
 * One table numbers both trees being compared, and each node is read once.
 */
export function shapeTable(
  includes: (node: LayoutNode) => boolean = () => true,
): (node: LayoutNode) => number {
  const numbers = new Map<string, number>();
  const known = new WeakMap<LayoutNode, number>();
  const shapeOf = (node: LayoutNode): number => {
    const cached = known.get(node);
    if (cached !== undefined) return cached;
    const children = node.children.filter(includes).map(shapeOf);
    const key = `${node.kind}${node.ref === undefined ? "" : `<${node.ref}>`}(${children.join(",")})`;
    let shape = numbers.get(key);
    if (shape === undefined) {
      shape = numbers.size;
      numbers.set(key, shape);
    }
    known.set(node, shape);
    return shape;
  };
  return shapeOf;
}

/** Deeper than any real screen; comparisons walk trees recursively, so this keeps them off the stack limit. */
export const MAX_LAYOUT_DEPTH = 256;

/** Throws when a layout nests deeper than `MAX_LAYOUT_DEPTH`, so no comparison answers for a tree it can't walk. */
export function checkDepth(...roots: readonly LayoutNode[]): void {
  const pending = roots.map((node) => ({ node, depth: 1 }));
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (next.depth > MAX_LAYOUT_DEPTH) {
      throw new Error(
        `Can't compare a layout nested deeper than ${MAX_LAYOUT_DEPTH} levels, at ${next.node.id}.`,
      );
    }
    for (const child of next.node.children) pending.push({ node: child, depth: next.depth + 1 });
  }
}
