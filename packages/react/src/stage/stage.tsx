import type { Platform, Selection, Variant } from "@codual/variants-core/browser";
import type { Rect, VariantDetails } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { type PreviewStatus, previewStatus } from "../variant-state.js";
import { Phone } from "./phone.js";
import { PlatformMenu } from "./platform-menu.js";
import { PreviewPlaceholder, StatusIcon, statusLine, useIsSlowPreview } from "./preview-placeholder.js";
import { Regions } from "./regions.js";

/** A phone screen's height over its width. */
const PHONE_ASPECT = "844 / 390";

/**
 * The phone fills the canvas's height but for a margin above it and the status line's room below. Where it would be
 * wide enough to reach the platform picker in the corner, it is short enough instead to sit below the picker's row;
 * it never gets wider than the canvas.
 */
const PHONE_HEIGHT = `min(
  calc(100cqh - 64px),
  max(calc(100cqh - 96px), calc((100cqw - 288px) * ${PHONE_ASPECT})),
  calc((100cqw - 48px) * ${PHONE_ASPECT})
)`;

/** Outlines the phone while the ask box's whole-screen chip is pointed at. */
const WHOLE_SCOPE_OUTLINE =
  "outline-offset-4 outline-variants-selection group-has-[[data-whole-scope]:hover]/workspace:outline-2";

export interface StageProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly onPlatformChange: (platform: Platform) => void;
  readonly isSelecting: boolean;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  /** Selects an area dragged out on the screen with the Selector. */
  readonly onDraw: (frame: Rect) => void;
  /** Draws the preview again after it failed; without it, a missing preview has no "Try again". */
  readonly onRetryPreview: (() => void) | undefined;
  /** Where the variant's code changes can be read, offered when its preview failed. */
  readonly diffUrl: string | undefined;
}

/** The previewed variant on a big phone, its platform in the corner, and what its preview is doing below it. */
export function Stage({
  variant,
  details,
  platform,
  onPlatformChange,
  onRetryPreview,
  diffUrl,
  ...selector
}: StageProps) {
  const screen = details?.screens[platform]?.[0];
  const status = previewStatus(variant, details, platform);
  return (
    <section
      aria-label="Preview"
      className="variants-dots relative flex min-h-0 min-w-0 flex-col items-center bg-variants-canvas [container-type:size]"
    >
      <div className="absolute top-3 right-6 z-20">
        <PlatformMenu
          variant={variant}
          details={details}
          platform={platform}
          onPlatformChange={onPlatformChange}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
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
      <div className="absolute inset-x-6 bottom-1 flex justify-center">
        <StatusLine status={status} onRetry={onRetryPreview} diffUrl={diffUrl} />
      </div>
    </section>
  );
}

/** What the phone shows, in words: "Your current screen", or the variant's name. */
function shownName(variant: Variant, details: VariantDetails | undefined): string {
  if (variant.parent === null) return "Your current screen";
  return details?.name ?? variant.id;
}

interface StatusLineProps {
  readonly status: PreviewStatus;
  readonly onRetry: (() => void) | undefined;
  readonly diffUrl: string | undefined;
}

const LINK = cn(
  "cursor-pointer rounded font-medium text-foreground underline decoration-input underline-offset-4 hover:decoration-foreground",
  FOCUS_RING,
);

/** The line under the phone while the preview isn't ready: why, and what to do when it failed. None once ready. */
function StatusLine({ status, onRetry, diffUrl }: StatusLineProps) {
  const isSlow = useIsSlowPreview(status);
  if (status.kind === "ready") return null;
  return (
    <p className="flex min-h-7 max-w-[min(560px,100%)] flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-variants-meta text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <StatusIcon status={status} className="size-3.5 shrink-0" />
        {statusLine(status, isSlow)}
      </span>
      {status.kind === "failed" && onRetry !== undefined && (
        <button type="button" onClick={onRetry} className={LINK}>
          Try again
        </button>
      )}
      {status.kind === "failed" && diffUrl !== undefined && (
        <a href={diffUrl} target="_blank" rel="noreferrer" className={LINK}>
          See code changes
        </a>
      )}
    </p>
  );
}
