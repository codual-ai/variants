import type { CodeSpan, LayoutNode } from "./facts.js";
import { shapeTable } from "./shapes.js";
import { holds, placeOf } from "./spans.js";

/**
 * Walks down to the selected nodes. Nodes wholly inside the selection may change freely; siblings beside them
 * must keep their shape and stay before or after them; every other node must keep its shape. `rewritten` is
 * where the selection sits in the variant.
 */
export function outsideLayoutReasons(
  base: LayoutNode,
  variant: LayoutNode,
  selection: CodeSpan,
  rewritten: CodeSpan,
): string[] {
  const shapeOf = shapeTable();
  const reasons: string[] = [];
  const visit = (before: LayoutNode, after: LayoutNode) => {
    if (placeOf(before.span, selection) === "inside" || shapeOf(before) === shapeOf(after)) return;
    if (!holds(before.span, selection) || before.kind !== after.kind || before.ref !== after.ref) {
      reasons.push(`layout: ${before.id} changed outside the selection`);
      return;
    }
    const pairs = childrenBeside(before.children, after.children, selection, rewritten);
    if (pairs === undefined) {
      reasons.push(`layout: ${before.id} has other children outside the selection`);
      return;
    }
    for (const [child, counterpart] of pairs) visit(child, counterpart);
  };
  visit(base, variant);
  return reasons;
}

/**
 * The selection's span in the variant: its start moves as far as the layout root's start (an import added above
 * the view moves both), and its end as far as the root's end, since only the part's rewrite should have changed
 * the code's length inside the view. Undefined when the root's span neither holds the selection nor lies in it.
 */
export function variantSelection(
  base: LayoutNode,
  variant: LayoutNode,
  selection: CodeSpan,
): CodeSpan | undefined {
  if (!holds(base.span, selection) && placeOf(base.span, selection) !== "inside") return undefined;
  return {
    ...selection,
    start: selection.start + variant.span.start - base.span.start,
    end: selection.end + variant.span.end - base.span.end,
  };
}

/**
 * Pairs the base's children outside the selection with the variant's: those starting before the selection with
 * the variant's children starting before `rewritten`, those after it with the variant's last children. Undefined when the
 * counts can't match, or, with no child selected, when the variant has children the base doesn't.
 */
function childrenBeside(
  base: readonly LayoutNode[],
  variant: readonly LayoutNode[],
  selection: CodeSpan,
  rewritten: CodeSpan,
): [LayoutNode, LayoutNode][] | undefined {
  const leading = base.filter((child) => placeOf(child.span, selection) === "before");
  const trailing = base.filter((child) => placeOf(child.span, selection) === "after");
  const anySelected = leading.length + trailing.length < base.length;
  const variantLeading = variant.filter((child) => placeOf(child.span, rewritten) === "before");
  const free = variant.length - variantLeading.length - trailing.length;
  if (variantLeading.length !== leading.length || free < 0 || (!anySelected && free > 0)) return undefined;
  const counterparts = [...variantLeading, ...variant.slice(variant.length - trailing.length)];
  return [...leading, ...trailing].flatMap<[LayoutNode, LayoutNode]>((child, index) => {
    const counterpart = counterparts[index];
    return counterpart === undefined ? [] : [[child, counterpart]];
  });
}
