import type { Rect } from "../types.js";

/** Regions whose areas differ by less than this share of the larger are the same size, such as cards in a hand. */
const SAME_SIZE = 0.05;

const areaOf = ({ width, height }: Rect) => width * height;

function bySizeLargestFirst(left: Rect, right: Rect): number {
  const [leftArea, rightArea] = [areaOf(left), areaOf(right)];
  if (Math.abs(leftArea - rightArea) <= SAME_SIZE * Math.max(leftArea, rightArea)) return 0;
  return rightArea - leftArea;
}

/**
 * Orders placed regions largest first, so where they overlap the smallest is drawn last, on top, and the pointer
 * lands on the smallest region under it. Regions the same size keep the screen's order, so the one drawn on top of
 * the screen, such as the last card in a fanned hand, stays on top.
 */
export function stackOrder<T extends { readonly rect: Rect }>(regions: readonly T[]): T[] {
  return [...regions].sort((left, right) => bySizeLargestFirst(left.rect, right.rect));
}
