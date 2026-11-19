/** A decoded image: `data` holds 4 bytes (red, green, blue, alpha) per pixel, row by row. */
export interface DecodedImage {
  width: number;
  height: number;
  data: Uint8Array;
}

const HASH_COLUMNS = 9;
const HASH_ROWS = 8;
const BYTES_PER_PIXEL = 4;
const HEX_DIGIT_BITS = 4;

/**
 * A 64-bit difference hash: the image shrunk to 9 × 8 grey cells by averaging, then one bit per cell saying
 * whether it is darker than its right neighbor. Close renders give hashes a few bits apart.
 */
export function differenceHash(image: DecodedImage): string {
  const { width, height, data } = image;
  if (width < HASH_COLUMNS || height < HASH_ROWS) {
    throw new Error(
      `Can't hash a ${width} × ${height} image: it must be at least ${HASH_COLUMNS} × ${HASH_ROWS}.`,
    );
  }
  if (data.length !== width * height * BYTES_PER_PIXEL) {
    throw new Error(
      `Can't hash the image: ${width} × ${height} RGBA needs ${width * height * BYTES_PER_PIXEL} bytes.`,
    );
  }
  const cells = greyCells(image);
  let bits = "";
  for (let row = 0; row < HASH_ROWS; row++) {
    for (let column = 0; column < HASH_COLUMNS - 1; column++) {
      const here = cells[row * HASH_COLUMNS + column] ?? 0;
      const right = cells[row * HASH_COLUMNS + column + 1] ?? 0;
      bits += here < right ? "1" : "0";
    }
  }
  return BigInt(`0b${bits}`)
    .toString(16)
    .padStart(bits.length / HEX_DIGIT_BITS, "0");
}

/** How many of two hashes' bits differ. */
export function hashDistance(first: string, second: string): number {
  let difference = BigInt(`0x${first}`) ^ BigInt(`0x${second}`);
  let count = 0;
  for (; difference > 0n; difference >>= 1n) count += Number(difference & 1n);
  return count;
}

/** The mean brightness of each cell, reading every pixel once. */
function greyCells({ width, height, data }: DecodedImage): Float64Array {
  const sums = new Float64Array(HASH_COLUMNS * HASH_ROWS);
  const counts = new Float64Array(HASH_COLUMNS * HASH_ROWS);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * HASH_ROWS) / height);
    for (let x = 0; x < width; x++) {
      const cell = row * HASH_COLUMNS + Math.floor((x * HASH_COLUMNS) / width);
      const at = (y * width + x) * BYTES_PER_PIXEL;
      sums[cell] = (sums[cell] ?? 0) + luminance(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  }
  return sums.map((sum, cell) => sum / (counts[cell] ?? 1));
}

// ITU-R BT.601 weights, the usual choice for perceptual hashes.
const luminance = (red: number, green: number, blue: number) => 0.299 * red + 0.587 * green + 0.114 * blue;
