import type { Ask } from "../types.js";

export const CARD_WIDTH = 100;
export const THUMB_HEIGHT = 186;
const CARD_HEIGHT = THUMB_HEIGHT + 58;
const COLUMN_GAP = 18;
export const COLUMN_STEP = CARD_WIDTH + COLUMN_GAP;
const MIN_COLUMNS = 3;
export const ROOT_WIDTH = 150;
export const ROOT_HEIGHT = 52;
export const FIRST_ROW = 112;
const ROW_STEP = CARD_HEIGHT + 82;
/** How far above a row its lines branch out. */
export const BRANCH_RISE = 22;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface RoundsLayout {
  readonly width: number;
  readonly height: number;
  /** Each variant card's top-left corner; the original sits centered on the first line instead. */
  readonly cards: ReadonlyMap<string, Point>;
  /** Where each round's lines leave its parent: the middle of the parent's bottom edge. */
  readonly parents: ReadonlyMap<string, Point>;
}

/** Each ask is one row, its variants side by side from the left, under the original at the top. */
/** `columns` is how many cards a row must fit at least, such as the empty slots before the first ask. */
export function layoutRounds(root: string, asks: readonly Ask[], columns = MIN_COLUMNS): RoundsLayout {
  const widest = Math.max(0, ...asks.map((ask) => ask.variants.length));
  const width = Math.max(columns, MIN_COLUMNS, widest) * COLUMN_STEP - COLUMN_GAP;
  const cards = new Map<string, Point>();
  const bottoms = new Map<string, Point>([[root, { x: width / 2, y: ROOT_HEIGHT }]]);
  const parents = new Map<string, Point>();
  asks.forEach((ask, row) => {
    const y = FIRST_ROW + row * ROW_STEP;
    const parent = bottoms.get(ask.from);
    if (parent !== undefined) parents.set(ask.id, parent);
    ask.variants.forEach((id, column) => {
      const x = column * COLUMN_STEP;
      cards.set(id, { x, y });
      bottoms.set(id, { x: x + CARD_WIDTH / 2, y: y + CARD_HEIGHT });
    });
  });
  const height =
    asks.length === 0 ? FIRST_ROW + CARD_HEIGHT : FIRST_ROW + (asks.length - 1) * ROW_STEP + CARD_HEIGHT;
  return { width, height, cards, parents };
}
