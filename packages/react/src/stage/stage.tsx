import type { Platform, Selection, Variant } from "@codual/variants-core/browser";
import type { ReactNode } from "react";
import type { Rect, VariantDetails } from "../types.js";
import { cn } from "../ui/cn.js";
import { previewStatus } from "../variant-state.js";
import { Phone } from "./phone.js";
import { PreviewPlaceholder } from "./preview-placeholder.js";
import { PreviewProgress } from "./preview-status.js";
import { Regions } from "./regions.js";

/** A phone screen's height over its width. */
export const PHONE_ASPECT = "844 / 390";

/** The phone fills the height left under the bar, but for the status line's room below it; never wider than its side. */
const PHONE_HEIGHT = `min(100cqh, calc((100cqw - 48px) * ${PHONE_ASPECT}))`;

/** Outlines the phone while the ask box's whole-screen chip is pointed at. */
export const WHOLE_SCOPE_OUTLINE =
  "outline-offset-4 outline-variants-selection group-has-[[data-whole-scope]:hover]/workspace:outline-2";

export interface StageProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly isSelecting: boolean;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  /** Selects an area dragged out on the screen with the Selector. */
  readonly onDraw: (frame: Rect) => void;
  /** What's above the phone. */
  readonly bar: ReactNode;
}

/** The previewed variant on a big phone, its name and actions above, and what its preview is doing below it. */
export function Stage({ variant, details, platform, bar, ...selector }: StageProps) {
  const screen = details?.screens[platform]?.[0];
  const status = previewStatus(variant, details, platform);
  return (
    <section aria-label="Preview" className="variants-dots flex min-h-0 min-w-0 flex-col bg-variants-canvas">
      {bar}
      <div className="relative min-h-0 flex-1 pb-6 [container-type:size]">
        <div className="flex size-full items-center justify-center">
          <Phone
            platform={platform}
            image={screen?.image ?? null}
            height={PHONE_HEIGHT}
            alt={shownName(variant, details)}
            placeholder={<PreviewPlaceholder status={status} size="phone" />}
            className={cn("shadow-variants-phone", WHOLE_SCOPE_OUTLINE)}
          >
            {screen !== undefined && <Regions screen={screen} {...selector} />}
          </Phone>
        </div>
        <div className="absolute inset-x-6 bottom-0.5">
          <PreviewProgress status={status} />
        </div>
      </div>
    </section>
  );
}

/** What the phone shows, in words: "Your current screen", or the variant's name. */
export function shownName(variant: Variant, details: VariantDetails | undefined): string {
  if (variant.parent === null) return "Your current screen";
  return details?.name ?? variant.id;
}
