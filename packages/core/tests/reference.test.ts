import { describe, expect, it } from "vitest";
import { imageTypeOfBase64, MAX_REFERENCE_BYTES, referenceSchema } from "../src/index.js";

const base64 = (text: string) => Buffer.from(text, "latin1").toString("base64");
const PNG = "\x89PNG\r\n\x1a\n";
const isImage = (data: string) => referenceSchema.safeParse({ kind: "image", data }).success;

describe("reference images", () => {
  it("knows png, jpg and webp by their first bytes, not their names", () => {
    expect(imageTypeOfBase64(base64(`${PNG}....`))).toBe("png");
    expect(imageTypeOfBase64(base64("\xff\xd8\xff\xe0"))).toBe("jpeg");
    expect(imageTypeOfBase64(base64("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(imageTypeOfBase64(base64("RIFF\0\0\0\0WAVE"))).toBeUndefined();
    expect(imageTypeOfBase64(base64("<svg xmlns="))).toBeUndefined();
    expect(imageTypeOfBase64("not base64!")).toBeUndefined();
  });

  it("takes an image of exactly the size limit, padding and all, and nothing a byte larger", () => {
    const sized = (size: number) => base64(PNG.padEnd(size, "x"));
    // 2,000,000 bytes end in one "=", one byte fewer in "==", and one more in none.
    expect(isImage(sized(MAX_REFERENCE_BYTES - 1))).toBe(true);
    expect(isImage(sized(MAX_REFERENCE_BYTES))).toBe(true);
    expect(isImage(sized(MAX_REFERENCE_BYTES + 1))).toBe(false);
    expect(isImage(sized(MAX_REFERENCE_BYTES + 2))).toBe(false);
  });

  it("refuses a file that only claims to be an image, and links that aren't web pages", () => {
    expect(isImage(base64("#!/bin/sh\necho hi"))).toBe(false);
    expect(referenceSchema.safeParse({ kind: "link", url: "file:///etc/passwd" }).success).toBe(false);
    expect(referenceSchema.safeParse({ kind: "link", url: "https://example.com/pricing" }).success).toBe(
      true,
    );
  });

  it("refuses a long run of padding quickly", () => {
    const started = performance.now();
    expect(referenceSchema.safeParse({ kind: "image", data: `${"=".repeat(40_000)}!` }).success).toBe(false);
    expect(performance.now() - started).toBeLessThan(200);
  });
});
