import { inflateSync } from "node:zlib";

const SIGNATURE_BYTES = 8;
const CHUNK_OVERHEAD = 12;
const BYTES_PER_PIXEL: Readonly<Record<number, number>> = { 2: 3, 6: 4 };

/** Where a PNG's header keeps its width, then its height, as 4-byte numbers. */
const WIDTH_AT = 16;
const HEIGHT_AT = 20;

/** A PNG's width and height in pixels, read from its header. */
export function pngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(WIDTH_AT), height: view.getUint32(HEIGHT_AT) };
}

/** A screenshot's pixels, row after row, with how many bytes each pixel takes. */
export interface Pixels {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
}

/** Decodes an 8-bit RGB or RGBA PNG without interlacing, as the simulator's screenshots are. */
export function pngPixels(png: Uint8Array): Pixels {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [];
  let header: { width: number; height: number; channels: number } | undefined;
  for (let offset = SIGNATURE_BYTES; offset < png.length; ) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") header = headerOf(body);
    if (type === "IDAT") parts.push(body);
    offset += length + CHUNK_OVERHEAD;
  }
  if (header === undefined) throw new Error("The screenshot isn't a PNG Codual can read.");
  return { ...header, data: unfiltered(inflateSync(Buffer.concat(parts)), header) };
}

function headerOf(body: Uint8Array) {
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const [bitDepth, colorType, , , interlace] = body.subarray(8, 13);
  const channels = BYTES_PER_PIXEL[colorType ?? -1];
  if (bitDepth !== 8 || interlace !== 0 || channels === undefined) return undefined;
  return { width: view.getUint32(0), height: view.getUint32(4), channels };
}

/** Undoes each row's PNG filter, so the bytes are the pixels themselves. */
function unfiltered(filtered: Uint8Array, { width, height, channels }: Omit<Pixels, "data">): Uint8Array {
  const stride = width * channels;
  const data = new Uint8Array(stride * height);
  for (let row = 0; row < height; row += 1) {
    const filter = filtered[row * (stride + 1)];
    const source = filtered.subarray(row * (stride + 1) + 1, (row + 1) * (stride + 1));
    for (let index = 0; index < stride; index += 1) {
      const at = row * stride + index;
      const left = index >= channels ? (data[at - channels] ?? 0) : 0;
      const up = row > 0 ? (data[at - stride] ?? 0) : 0;
      const upLeft = row > 0 && index >= channels ? (data[at - stride - channels] ?? 0) : 0;
      data[at] = ((source[index] ?? 0) + predictor(filter, left, up, upLeft)) & 0xff;
    }
  }
  return data;
}

function predictor(filter: number | undefined, left: number, up: number, upLeft: number): number {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return Math.floor((left + up) / 2);
    case 4:
      return paeth(left, up, upLeft);
    default:
      throw new Error("The screenshot isn't a PNG Codual can read.");
  }
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}
