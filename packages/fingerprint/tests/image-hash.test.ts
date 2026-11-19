import { describe, expect, it } from "vitest";
import { type DecodedImage, differenceHash, hashDistance, SAME_RENDER_DISTANCE } from "../src/index.js";

const WIDTH = 90;
const HEIGHT = 160;

/** An opaque image whose grey level at each pixel is `shade(x, y)`. */
function image(shade: (x: number, y: number) => number, width = WIDTH, height = HEIGHT): DecodedImage {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      data.fill(shade(x, y), at, at + 3);
      data[at + 3] = 255;
    }
  }
  return { width, height, data };
}

const stripes = (x: number) => (Math.floor(x / 10) % 2 === 0 ? 40 : 220);

describe("differenceHash", () => {
  it("gives 16 hex digits, the same for the same image", () => {
    const hash = differenceHash(image(stripes));
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    expect(hashDistance(hash, differenceHash(image(stripes)))).toBe(0);
  });

  it("keeps close renders within the same-render distance", () => {
    const tweaked = image((x, y) => (y < 4 && x < 4 ? 0 : stripes(x)));
    expect(hashDistance(differenceHash(image(stripes)), differenceHash(tweaked))).toBeLessThanOrEqual(
      SAME_RENDER_DISTANCE,
    );
  });

  it("sets different renders far apart", () => {
    const inverted = image((x) => 255 - stripes(x));
    expect(hashDistance(differenceHash(image(stripes)), differenceHash(inverted))).toBeGreaterThan(
      SAME_RENDER_DISTANCE,
    );
  });

  it("refuses an image smaller than the grid", () => {
    expect(() => differenceHash(image(stripes, 8, 8))).toThrow("must be at least 9 × 8");
  });

  it("refuses pixel data of the wrong length", () => {
    expect(() => differenceHash({ width: WIDTH, height: HEIGHT, data: new Uint8Array(10) })).toThrow(
      "needs 57600 bytes",
    );
  });
});

describe("hashDistance", () => {
  it("counts the differing bits", () => {
    expect(hashDistance("0000000000000000", "000000000000000f")).toBe(4);
    expect(hashDistance("0000000000000000", "8000000000000001")).toBe(2);
    expect(hashDistance("ffffffffffffffff", "0000000000000000")).toBe(64);
  });
});
