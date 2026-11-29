import { type Pixels, pngPixels } from "./png-pixels.js";

const SETTLE_INTERVAL_MS = 250;
// Long enough for an entrance animation such as a card deal; a screen that never stops moving waits this long.
const SETTLE_LIMIT_MS = 10_000;
/** The most frames a settling screen takes: one now, then one per interval until the limit. */
export const MAX_SETTLE_FRAMES = SETTLE_LIMIT_MS / SETTLE_INTERVAL_MS + 1;
// A blinking cursor changes fewer pixels than this; a card dealt into a small badge changes more.
const STILL_FRACTION = 0.0002;

/** A screenshot and its decoded pixels. */
export interface Frame {
  png: Uint8Array;
  pixels: Pixels;
}

/** Whether fewer than `STILL_FRACTION` of the pixels differ between two frames of the same size. */
export function isStill(before: Pixels, after: Pixels): boolean {
  if (before.width !== after.width || before.height !== after.height || before.channels !== after.channels)
    return false;
  const { channels, data } = before;
  const pixelCount = before.width * before.height;
  const limit = pixelCount * STILL_FRACTION;
  let changed = 0;
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    if (pixelDiffers(data, after.data, pixel * channels, channels)) changed += 1;
    if (changed >= limit) return false;
  }
  return true;
}

function pixelDiffers(before: Uint8Array, after: Uint8Array, start: number, channels: number): boolean {
  for (let index = start; index < start + channels; index += 1)
    if (before[index] !== after[index]) return true;
  return false;
}

/**
 * The first frame barely different from the one before it, taking frames only until then; a screen still moving
 * after `maxFrames` (a spinner) gets its last frame.
 */
export async function settledFrame(
  frames: AsyncIterable<Frame> | Iterable<Frame>,
  maxFrames = MAX_SETTLE_FRAMES,
): Promise<Uint8Array> {
  let previous: Frame | undefined;
  let taken = 0;
  for await (const frame of frames) {
    taken += 1;
    const isSettled = previous !== undefined && isStill(previous.pixels, frame.pixels);
    if (isSettled || taken === maxFrames) return frame.png;
    previous = frame;
  }
  if (previous === undefined) throw new Error("The screen gave no frame to capture.");
  return previous.png;
}

/** Frames of the screen, one now and one every interval after, for as long as they're read. */
export async function* framesOf(capture: () => Promise<Uint8Array>): AsyncGenerator<Frame> {
  yield frameOf(await capture());
  while (true) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_INTERVAL_MS));
    yield frameOf(await capture());
  }
}

const frameOf = (png: Uint8Array): Frame => ({ png, pixels: pngPixels(png) });
