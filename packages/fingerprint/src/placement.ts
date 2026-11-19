import type { CodeSpan, LayoutNode } from "./facts.js";
import { holds } from "./spans.js";

/**
 * For each element of the layout, in tree order, the keys of the facts it holds (an element holds the facts whose
 * span its own span holds, deepest element first), sorted so their order within the element doesn't matter;
 * facts no element holds come last. Two layouts of the same shape give lists that line up element by element.
 */
export function keysByElement<T extends { span?: CodeSpan | undefined }>(
  layout: LayoutNode,
  items: readonly T[],
  keyOf: (item: T) => string,
): string[] {
  const elements = inTreeOrder(layout);
  const indexOf = new Map(elements.map((element, index) => [element, index]));
  const sortedChildren = new Map(elements.map((element) => [element, [...element.children].sort(bySpan)]));
  const held: string[][] = Array.from({ length: elements.length + 1 }, () => []);
  for (const item of items) {
    const owner = item.span === undefined ? undefined : deepestHolder(layout, item.span, sortedChildren);
    held[(owner === undefined ? undefined : indexOf.get(owner)) ?? elements.length]?.push(keyOf(item));
  }
  return held.map((keys) => JSON.stringify(keys.sort()));
}

function inTreeOrder(root: LayoutNode): LayoutNode[] {
  const order: LayoutNode[] = [];
  const pending = [root];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    order.push(node);
    pending.push(...[...node.children].reverse());
  }
  return order;
}

function deepestHolder(
  root: LayoutNode,
  span: CodeSpan,
  sortedChildren: ReadonlyMap<LayoutNode, readonly LayoutNode[]>,
): LayoutNode | undefined {
  if (!holds(root.span, span)) return undefined;
  let node = root;
  for (let child = childHolding(sortedChildren.get(node) ?? [], span); child !== undefined; ) {
    node = child;
    child = childHolding(sortedChildren.get(node) ?? [], span);
  }
  return node;
}

/** The child holding `span`: siblings don't overlap, so only the last one starting at or before it can. */
function childHolding(children: readonly LayoutNode[], span: CodeSpan): LayoutNode | undefined {
  let [low, high] = [0, children.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    const child = children[middle];
    if (child !== undefined && bySpan(child, { span }) <= 0) low = middle + 1;
    else high = middle;
  }
  const candidate = children[low - 1];
  return candidate !== undefined && holds(candidate.span, span) ? candidate : undefined;
}

function bySpan(first: { span: CodeSpan }, second: { span: CodeSpan }): number {
  if (first.span.file !== second.span.file) return first.span.file < second.span.file ? -1 : 1;
  return first.span.start - second.span.start;
}
