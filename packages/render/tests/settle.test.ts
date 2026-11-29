import { describe, expect, it } from "vitest";
import { pngPixels } from "../src/png-pixels.js";
import { type Frame, MAX_SETTLE_FRAMES, settledFrame } from "../src/settle.js";
import { rgbaPng } from "./helpers/png.js";

const SIZE = 200;
const WHITE = [255, 255, 255, 255] as const;
const RED = [200, 30, 30, 255] as const;

/** A frame of a white screen with a red block covering `rows` rows from the top, `cursor` pixels lit at the bottom. */
function frame(rows: number, cursor = 0): Frame {
  const png = rgbaPng(SIZE, SIZE, (x, y) => {
    if (y === SIZE - 1 && x < cursor) return [255, 240, 200, 255];
    return y < rows ? RED : WHITE;
  });
  return { png, pixels: pngPixels(png) };
}

function* counted(frames: readonly Frame[], taken: { count: number }) {
  for (const each of frames) {
    taken.count += 1;
    yield each;
  }
}

describe("settledFrame", () => {
  it("keeps the first frame that matches the one before, taking no more", async () => {
    const taken = { count: 0 };
    const frames = [frame(0), frame(10), frame(20), frame(20), frame(30)];
    expect(await settledFrame(counted(frames, taken))).toBe(frames[3]?.png);
    expect(taken.count).toBe(4);
  });

  it("settles while a blinking cursor keeps changing a few pixels", async () => {
    const frames = [frame(20, 0), frame(20, 3), frame(20, 6)];
    expect(await settledFrame(frames)).toBe(frames[1]?.png);
  });

  it("keeps waiting while a row of pixels keeps changing, then gives the latest frame at the limit", async () => {
    const moving = Array.from({ length: MAX_SETTLE_FRAMES + 5 }, (_, index) =>
      frame(index % 2 === 0 ? 5 : 6),
    );
    expect(await settledFrame(moving)).toBe(moving[MAX_SETTLE_FRAMES - 1]?.png);
  });

  it("refuses a screen with no frame", async () => {
    await expect(settledFrame([])).rejects.toThrow("no frame");
  });
});

describe("pngPixels", () => {
  it("reads an Up-filtered RGBA screenshot back to its pixels", () => {
    const { width, height, channels, data } = pngPixels(frame(1).png);
    expect({ width, height, channels }).toEqual({ width: SIZE, height: SIZE, channels: 4 });
    expect([...data.subarray(0, 4)]).toEqual([...RED]);
    expect([...data.subarray(SIZE * 4, SIZE * 4 + 4)]).toEqual([...WHITE]);
  });
});
