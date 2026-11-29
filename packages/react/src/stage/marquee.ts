import type { Point, Rect } from "../types.js";

export interface Size {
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

/**
 * A frame of the box a picture fills with `object-fit: cover` as a frame of the picture itself: the picture is scaled
 * to cover the box and centered, so its overflowing edges are cut off. Clamped to the picture.
 */
export function coverToPicture(frame: Rect, box: Size, picture: Size): Rect {
  const scale = Math.max(box.width / picture.width, box.height / picture.height);
  const shown = { width: picture.width * scale, height: picture.height * scale };
  const left = (box.width - shown.width) / 2;
  const top = (box.height - shown.height) / 2;
  const x = clamp((frame.x * box.width - left) / shown.width, 1);
  const y = clamp((frame.y * box.height - top) / shown.height, 1);
  const right = clamp(((frame.x + frame.width) * box.width - left) / shown.width, 1);
  const bottom = clamp(((frame.y + frame.height) * box.height - top) / shown.height, 1);
  return { x, y, width: right - x, height: bottom - y };
}
