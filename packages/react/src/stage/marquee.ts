import type { Rect } from "../types.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** A drag shorter than this, in pixels on screen, is a click. */
const DRAG_START_PX = 4;
/** An area thinner or shorter than this, in pixels on screen, is too small to ask about. */
export const MIN_AREA_PX = 24;

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/**
 * The area dragged from `start` to `end` over a screenshot shown at `shown` size, clamped to the screenshot, as
 * fractions of its width and height; `null` when it's smaller than `MIN_AREA_PX` either way.
 */
export function dragFrame(start: Point, end: Point, shown: Size): Rect | null {
  const [x1, x2] = [clamp(start.x, shown.width), clamp(end.x, shown.width)];
  const [y1, y2] = [clamp(start.y, shown.height), clamp(end.y, shown.height)];
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (width < MIN_AREA_PX || height < MIN_AREA_PX) return null;
  return {
    x: Math.min(x1, x2) / shown.width,
    y: Math.min(y1, y2) / shown.height,
    width: width / shown.width,
    height: height / shown.height,
  };
}

/** Whether a press has moved far enough to be a drag rather than a click. */
export const isDrag = (start: Point, end: Point) =>
  Math.hypot(end.x - start.x, end.y - start.y) >= DRAG_START_PX;
