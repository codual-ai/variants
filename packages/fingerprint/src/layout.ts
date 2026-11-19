import type { LayoutNode } from "./facts.js";
import { shapeTable } from "./shapes.js";

/**
 * Why the layout changed: the tree of kinds, compared position by position, so moving a sibling is a change.
 * Text and styling are other aspects. Each difference is reported once, at the highest node where it shows.
 */
export function layoutReasons(base: LayoutNode, variant: LayoutNode): string[] {
  const shapeOf = shapeTable();
  const reasons: string[] = [];
  const visit = (before: LayoutNode, after: LayoutNode) => {
    if (shapeOf(before) === shapeOf(after)) return;
    const reason = nodeChange(before, after, shapeOf);
    if (reason !== undefined) {
      reasons.push(`layout: ${reason}`);
      return;
    }
    for (const [index, child] of before.children.entries()) {
      const counterpart = after.children[index];
      if (counterpart !== undefined) visit(child, counterpart);
    }
  };
  visit(base, variant);
  return reasons;
}

/** What changed at this node itself, or undefined when only something below it did. */
function nodeChange(
  before: LayoutNode,
  after: LayoutNode,
  shapeOf: (node: LayoutNode) => number,
): string | undefined {
  if (before.kind !== after.kind) return `${before.id} is now ${after.kind}, was ${before.kind}`;
  if (before.ref !== after.ref)
    return `${before.id} now shows ${after.ref ?? "nothing"}, was ${before.ref ?? "nothing"}`;
  const beforeCount = before.children.length;
  const afterCount = after.children.length;
  if (beforeCount !== afterCount) return `${before.id} has ${afterCount} children, had ${beforeCount}`;
  // The node's shape differs while its kind and child count don't, so the same children mean a new order.
  if (sameItems(before.children.map(shapeOf), after.children.map(shapeOf))) {
    return `${before.id}'s children are in a new order`;
  }
  return undefined;
}

function sameItems(first: readonly number[], second: readonly number[]): boolean {
  const sorted = (items: readonly number[]) => [...items].sort((a, b) => a - b);
  const [left, right] = [sorted(first), sorted(second)];
  return left.every((item, index) => item === right[index]);
}
