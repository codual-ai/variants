import { type Reference, referenceSchema } from "@codual/variants-core/browser";
import type { Rect } from "../types.js";

/** A picture of `rect` cut from the preview at `src`, as an image reference; `null` when it can't be cut. */
export async function cropPicture(src: string, rect: Rect): Promise<Reference | null> {
  const image = new Image();
  // A host can serve pictures from an address of its own, whose pixels are only readable when it allows that.
  image.crossOrigin = "anonymous";
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(rect.width * image.naturalWidth));
  canvas.height = Math.max(1, Math.round(rect.height * image.naturalHeight));
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.drawImage(image, -rect.x * image.naturalWidth, -rect.y * image.naturalHeight);
  const data = canvas.toDataURL("image/png").split(",")[1] ?? "";
  const picture = referenceSchema.safeParse({ kind: "image", data });
  return picture.success ? picture.data : null;
}
