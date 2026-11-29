import type { Ask } from "../types.js";
import type { Versions } from "./versions.js";

export const CARD_WIDTH = 104;
export const THUMB_HEIGHT = 176;
const CARD_HEIGHT = THUMB_HEIGHT + 72;
const COLUMN_GAP = 11;
const COLUMN_STEP = CARD_WIDTH + COLUMN_GAP;
const MIN_COLUMNS = 3;
export const ROOT_WIDTH = 150;
export const ROOT_HEIGHT = 52;
/** The space between rows, which a round's label sits in. */
const ROW_GAP = 28;
/** An open round: its label, then its cards. */
export const LABEL_HEIGHT = 28;
const CARDS_OFFSET = LABEL_HEIGHT + 18;
/** A folded round is one short row: its label, and its variants' names. */
export const FOLDED_HEIGHT = 44;
/** How far above a row's cards its lines branch out. */
const BRANCH_RISE = 10;
/** A design's versions list under its card: a line for the design itself (v1), then one per Refine. */
export const VERSION_LINE = 20;
const VERSIONS_GAP = 6;
const NO_VERSIONS: Versions = { of: new Map(), designOf: new Map() };

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** One round's row: where it starts, whether it shows its cards, and where its label goes. */
export interface RoundRow<A extends Ask = Ask> {
  readonly ask: A;
  readonly top: number;
  readonly isOpen: boolean;
}

export interface RoundsLayout<A extends Ask = Ask> {
  readonly width: number;
  readonly height: number;
  /** The rounds in the order they were asked, so their numbers read in order from the top. */
  readonly rows: readonly RoundRow<A>[];
  /** Each open round's variant cards' top-left corners. */
  readonly cards: ReadonlyMap<string, Point>;
  /** Where each card's versions list starts, under the card, for a design with versions. */
  readonly versionLists: ReadonlyMap<string, Point>;
  /**
   * Each round's line from the card it grew from down to where it branches out to its cards, only when that card
   * is in the row right above; any other round names where it grew from in its label instead.
   */
  readonly trunks: ReadonlyMap<string, readonly [Point, Point]>;
}

/**
 * Lays the rounds out top to bottom in the order they were asked, open rounds with their cards and folded ones as a
 * row. A round grown from a card, or one of its versions, in the row right above gets a line from below its versions;
 * any other names its source instead.
 */
export function layoutRounds<A extends Ask>(
  root: string,
  asks: readonly A[],
  isOpen: (ask: A) => boolean = () => true,
  versions: Versions = NO_VERSIONS,
): RoundsLayout<A> {
  const widest = Math.max(0, ...asks.map((ask) => ask.variants.length));
  const width = Math.max(MIN_COLUMNS, widest) * COLUMN_STEP - COLUMN_GAP;
  const cards = new Map<string, Point>();
  const versionLists = new Map<string, Point>();
  const listHeight = (id: string) => {
    const count = versions.of.get(id)?.length ?? 0;
    return count === 0 ? 0 : VERSIONS_GAP + (count + 1) * VERSION_LINE;
  };
  const bottoms = new Map<string, Point>([[root, { x: width / 2, y: ROOT_HEIGHT }]]);
  const trunks = new Map<string, readonly [Point, Point]>();
  const rows: RoundRow<A>[] = [];
  let top = ROOT_HEIGHT + ROW_GAP;
  let above = new Set([root]);
  for (const ask of asks) {
    const open = isOpen(ask);
    rows.push({ ask, top, isOpen: open });
    const parent = bottoms.get(ask.from);
    const cardsTop = top + CARDS_OFFSET;
    if (parent !== undefined && above.has(ask.from)) {
      trunks.set(ask.id, [parent, { x: parent.x, y: open ? cardsTop - BRANCH_RISE : top }]);
    }
    const placed = open ? ask.variants : [];
    placed.forEach((id, column) => {
      const x = column * COLUMN_STEP;
      const bottom = { x: x + CARD_WIDTH / 2, y: cardsTop + CARD_HEIGHT + listHeight(id) };
      cards.set(id, { x, y: cardsTop });
      bottoms.set(id, bottom);
      if (listHeight(id) > 0) versionLists.set(id, { x, y: cardsTop + CARD_HEIGHT + VERSIONS_GAP });
      for (const version of versions.of.get(id) ?? []) bottoms.set(version.id, bottom);
    });
    above = new Set(
      placed.flatMap((id) => [id, ...(versions.of.get(id) ?? []).map((version) => version.id)]),
    );
    const tallest = Math.max(0, ...placed.map(listHeight));
    top += (open ? CARDS_OFFSET + CARD_HEIGHT + tallest : FOLDED_HEIGHT) + ROW_GAP;
  }
  const height = asks.length === 0 ? ROOT_HEIGHT : top - ROW_GAP;
  return { width, height, rows, cards, versionLists, trunks };
}
