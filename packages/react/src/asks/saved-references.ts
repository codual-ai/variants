import type { Reference } from "@codual/variants-core/browser";
import type { ShownReference } from "../types.js";
import { imageReferences } from "./references.js";

/** How long one saved image may take to load before it counts as missing. */
const IMAGE_LOAD_MS = 15_000;

/** The references an ask kept, ready to send again, and how many of its images couldn't be loaded. */
export interface LoadedReferences {
  readonly references: readonly Reference[];
  readonly missing: number;
}

/**
 * Loads the references an ask kept: links as they are, images read from where the source serves them. An image that
 * fails, takes too long, or is still loading when `signal` aborts counts as missing.
 */
export async function loadReferences(
  shown: readonly ShownReference[],
  signal?: AbortSignal,
): Promise<LoadedReferences> {
  const loaded = await Promise.all(shown.map((reference) => loadReference(reference, signal)));
  const references = loaded.filter((reference) => reference !== undefined);
  return { references, missing: loaded.length - references.length };
}

/** One kept reference, or undefined (counted as missing) when its image can't be loaded or isn't one any more. */
async function loadReference(
  reference: ShownReference,
  signal?: AbortSignal,
): Promise<Reference | undefined> {
  if (reference.kind === "link") return reference;
  const timeout = AbortSignal.timeout(IMAGE_LOAD_MS);
  const image = await loadImage(
    reference.src,
    signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
  ).catch(() => undefined);
  if (image?.kind !== "image" || reference.source === undefined) return image;
  return { ...image, source: reference.source };
}

async function loadImage(src: string, signal: AbortSignal): Promise<Reference | undefined> {
  const response = await fetch(src, { signal });
  if (!response.ok) return undefined;
  const [image] = await imageReferences([await response.blob()]);
  return image;
}
