import { randomUUID } from "node:crypto";
import { AppCrash } from "./app-crash.js";
import type { RenderResult, VariantInput } from "./job.js";
import { pngSize } from "./png-pixels.js";
import { placeElements, type ReportedElement } from "./screen-elements.js";
import { framesOf, settledFrame } from "./settle.js";

/** What a platform's warm host does for one variant. */
export interface VariantHost {
  /**
   * Puts the variant on screen and resolves, with the elements the host found on it, when the host reports that
   * exact render; rejects when it fails.
   */
  show(variant: VariantInput, renderId: string): Promise<readonly ReportedElement[]>;
  /** A PNG of what is on screen now; taken again until the screen settles. */
  capture(): Promise<Uint8Array>;
}

/** Renders variants one after another; a failed variant yields its error and the next one still renders. */
export async function* renderEach(
  variants: readonly VariantInput[],
  host: VariantHost,
): AsyncGenerator<RenderResult> {
  for (const variant of variants) yield await renderOne(variant, host);
}

/** Times a variant from its files being written to its PNG being taken, once the screen stops moving. */
async function renderOne(variant: VariantInput, host: VariantHost): Promise<RenderResult> {
  // A fresh id per render, so a late signal from an earlier render can never count for this one.
  const renderId = `${variant.id}-${randomUUID()}`;
  const started = performance.now();
  try {
    const reported = await host.show(variant, renderId);
    const png = await settledFrame(framesOf(() => host.capture()));
    const { width, height } = pngSize(png);
    const elements = placeElements(reported, width, height);
    return { variantId: variant.id, png, durationMs: Math.round(performance.now() - started), elements };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      variantId: variant.id,
      error: message,
      ...(error instanceof AppCrash && { crashDetail: error.detail }),
    };
  }
}
