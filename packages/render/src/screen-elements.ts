import { z } from "zod";

/** At most this many elements per screen, so a long list can't flood the signal or the Selector. */
export const MAX_ELEMENTS = 200;
/** Elements narrower or shorter than this, in screenshot pixels, are too small to point at. */
const MIN_SIDE_PIXELS = 12;
const MAX_TEXT_CHARS = 200;

/** A label or identifier, cut short rather than refused, so a long paragraph still has its place. */
const shortText = z.string().transform((text) => text.slice(0, MAX_TEXT_CHARS));

const roleSchema = z.enum(["button", "header", "image", "text", "other"]);

const frameSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
});

/** One accessibility element the host app found on screen, its frame in screenshot pixels. */
const reportedElementSchema = z.strictObject({
  frame: frameSchema,
  label: shortText.optional(),
  identifier: shortText.optional(),
  role: roleSchema,
});

/** An element on the rendered screen, its `rect` as fractions (0 to 1) of the screenshot's width and height. */
export const screenElementSchema = reportedElementSchema.omit({ frame: true }).extend({
  rect: frameSchema.extend({ width: z.number().min(0).max(1), height: z.number().min(0).max(1) }),
});

export type ElementRole = z.infer<typeof roleSchema>;
export type ReportedElement = z.infer<typeof reportedElementSchema>;
export type ScreenElement = z.infer<typeof screenElementSchema>;
export type Rect = ScreenElement["rect"];

/** The elements a host reported that Codual can read, big enough to point at, and no more than `MAX_ELEMENTS`. */
export function readElements(reported: unknown): ReportedElement[] {
  if (!Array.isArray(reported)) return [];
  return reported
    .flatMap((each) => {
      const element = reportedElementSchema.safeParse(each);
      return element.success ? [element.data] : [];
    })
    .filter(({ frame }) => frame.width >= MIN_SIDE_PIXELS && frame.height >= MIN_SIDE_PIXELS)
    .slice(0, MAX_ELEMENTS);
}

/** Places each element on a screenshot `width` × `height` pixels, clipped to it; ones fully off it are left out. */
export function placeElements(
  elements: readonly ReportedElement[],
  width: number,
  height: number,
): ScreenElement[] {
  return elements.flatMap(({ frame, ...rest }) => {
    const left = Math.max(frame.x, 0);
    const top = Math.max(frame.y, 0);
    const right = Math.min(frame.x + frame.width, width);
    const bottom = Math.min(frame.y + frame.height, height);
    if (right <= left || bottom <= top) return [];
    const rect = {
      x: left / width,
      y: top / height,
      width: (right - left) / width,
      height: (bottom - top) / height,
    };
    return [{ ...rest, rect }];
  });
}
