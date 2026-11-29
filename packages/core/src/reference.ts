import { z } from "zod";

/** An ask carries at most this many references. */
export const MAX_REFERENCES = 4;
/** Some agents' tools refuse larger images. */
export const MAX_REFERENCE_BYTES = 2_000_000;
export const IMAGE_RULE = "Images must be png, jpg or webp, under 2 MB, up to 4.";
const MAX_URL_LENGTH = 2_000;
/** A web page's or image's address: http or https only. */
export const webUrlSchema = z.url({ protocol: /^https?$/ }).max(MAX_URL_LENGTH);
// 16 base64 characters decode to the 12 bytes the signatures need.
const HEAD_LENGTH = 16;

const SIGNATURES = [
  { type: "png", parts: [[0, "\x89PNG\r\n\x1a\n"]] },
  { type: "jpeg", parts: [[0, "\xff\xd8\xff"]] },
  {
    type: "webp",
    parts: [
      [0, "RIFF"],
      [8, "WEBP"],
    ],
  },
] as const;

/** The image's type ("png", "jpeg" or "webp"), read from its first bytes rather than its name; else undefined. */
export function imageTypeOfBase64(data: string): string | undefined {
  let head: string;
  try {
    head = atob(data.slice(0, HEAD_LENGTH));
  } catch {
    return undefined;
  }
  const signature = SIGNATURES.find(({ parts }) => parts.every(([at, text]) => head.startsWith(text, at)));
  return signature?.type;
}

const decodedLength = (data: string) =>
  (data.length / 4) * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);

/** Something the user shows the agent with an ask: an image (base64) or a link to a page. */
export const referenceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("image"),
    data: z
      .base64()
      .refine(
        (data) => decodedLength(data) <= MAX_REFERENCE_BYTES && imageTypeOfBase64(data) !== undefined,
        IMAGE_RULE,
      ),
    /** The page the image came from, such as a find's, so it's still credited. */
    source: webUrlSchema.exactOptional(),
  }),
  z.strictObject({ kind: z.literal("link"), url: webUrlSchema }),
]);

export const referencesSchema = z.array(referenceSchema).max(MAX_REFERENCES);

export type Reference = z.infer<typeof referenceSchema>;
