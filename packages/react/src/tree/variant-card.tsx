import type { Platform, Variant } from "@codual/variants-core/browser";
import { Check, RotateCw } from "lucide-react";
import { Phone } from "../stage/phone.js";
import { PreviewPlaceholder, statusLabel } from "../stage/preview-placeholder.js";
import type { Point, VariantDetails } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { type PreviewStatus, previewStatus } from "../variant-state.js";
import { CARD_WIDTH, ROOT_HEIGHT, ROOT_WIDTH, THUMB_HEIGHT } from "./round-layout.js";

/** How a card or version says, for screen readers, that the next ask grows from it. */
export const CONTINUING = ", continuing from this";

interface VariantCardProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly at: Point;
  /** Where it sits, for screen readers: "Round 2, 1 of 3". */
  readonly round: string;
  readonly place: number;
  readonly of: number;
  readonly isOnPath: boolean;
  readonly isPreviewing: boolean;
  /** Whether Tab reaches the tree on it: the card of the design on the phone, or the root when that isn't shown. */
  readonly isTabStop: boolean;
  /** Whether the next ask grows from it. */
  readonly isBase: boolean;
  readonly onPreview: (variantId: string) => void;
  /** Draws its preview again; without it, a failed preview offers nothing to do. */
  readonly onRetry: ((variantId: string) => void) | undefined;
}

/** Try again sits just under the failed preview's icon, in the middle of the card's picture. */
const RETRY_TOP = THUMB_HEIGHT / 2 + 24;

const CARD = `absolute border border-border bg-card shadow-variants-sm transition-[border-color,box-shadow,translate] hover:-translate-y-px hover:border-input`;

/** How a card's preview status is said after its name, for screen readers: ", preview on the way". */
function spokenStatus(status: PreviewStatus): string {
  if (status.kind === "ready") return "";
  const words = statusLabel(status).split(" · ")[0] ?? "";
  return `, ${words.replace("…", "").toLowerCase()}`;
}

/** The variant's name and the why, for its tooltip. */
const describe = (name: string, details: VariantDetails | undefined) =>
  details?.summary ? `${name}. ${details.summary}` : name;

/**
 * One variant in the tree: its first screen, or its preview status in words where the picture goes, and its name.
 * A failed preview has its own Try again beside the card's button, never inside it.
 */
export function VariantCard(props: VariantCardProps) {
  const { variant, details, platform, at, isOnPath, isPreviewing, isTabStop, isBase, onPreview, onRetry } =
    props;
  const status = previewStatus(variant, details, platform);
  const name = details?.name ?? variant.id;
  const continuing = isBase ? CONTINUING : "";
  const label = `${props.round}, ${name}, ${props.place} of ${props.of}${spokenStatus(status)}${continuing}`;
  const isDrafting = status.kind === "drafting";
  const canRetry = status.kind === "failed" && onRetry !== undefined;
  return (
    <div
      style={{ left: at.x, top: at.y, width: CARD_WIDTH }}
      className={cn(
        CARD,
        "rounded-lg",
        isOnPath && "border-foreground hover:border-foreground",
        isPreviewing && "ring-1 ring-foreground",
      )}
    >
      {isBase && <BaseMark />}
      <Tooltip content={describe(name, details)}>
        <button
          type="button"
          aria-label={label}
          aria-pressed={isPreviewing}
          aria-disabled={isDrafting || undefined}
          tabIndex={isTabStop ? 0 : -1}
          data-variant={variant.id}
          onClick={() => !isDrafting && onPreview(variant.id)}
          className={cn("block w-full cursor-pointer rounded-lg px-1 pt-1 text-left", FOCUS_RING)}
        >
          <span className="grid place-items-center rounded-md bg-variants-canvas py-2">
            <Phone
              platform={platform}
              image={details?.screens[platform]?.[0]?.image ?? null}
              height={`${THUMB_HEIGHT}px`}
              alt=""
              placeholder={<PreviewPlaceholder status={status} size="card" showsLabel={!canRetry} />}
            />
          </span>
          <span className="line-clamp-2 px-1 py-2 text-variants-meta font-medium break-words">{name}</span>
        </button>
      </Tooltip>
      {canRetry && (
        <Button
          variant="outline"
          size="xs"
          aria-label={`Try again: ${name}`}
          onClick={() => onRetry(variant.id)}
          style={{ top: RETRY_TOP }}
          className="absolute left-1/2 -translate-x-1/2 bg-background"
        >
          <RotateCw aria-hidden />
          Try again
        </Button>
      )}
    </div>
  );
}

interface RootCardProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly left: number;
  readonly isPreviewing: boolean;
  readonly isTabStop: boolean;
  readonly onPreview: (variantId: string) => void;
}

/** The app as it is in the code, at the top of the tree. */
export function RootCard({
  variant,
  details,
  platform,
  left,
  isPreviewing,
  isTabStop,
  onPreview,
}: RootCardProps) {
  return (
    <button
      type="button"
      aria-pressed={isPreviewing}
      tabIndex={isTabStop ? 0 : -1}
      data-variant={variant.id}
      onClick={() => onPreview(variant.id)}
      style={{ left, top: 0, width: ROOT_WIDTH, height: ROOT_HEIGHT }}
      className={cn(
        CARD,
        FOCUS_RING,
        "flex cursor-pointer items-center gap-2 rounded-lg border-foreground py-2 pr-3 pl-2 text-left hover:translate-y-0 hover:border-foreground",
        isPreviewing && "ring-1 ring-foreground",
      )}
    >
      <Phone
        platform={platform}
        image={details?.screens[platform]?.[0]?.image ?? null}
        height="40px"
        alt=""
      />
      <span className="min-w-0">
        <span title={details?.name ?? variant.id} className="block truncate text-variants-meta font-medium">
          {details?.name ?? variant.id}
        </span>
        <span
          title={variant.branch}
          className="block truncate font-mono text-variants-meta text-muted-foreground"
        >
          {variant.branch}
        </span>
      </span>
    </button>
  );
}

/** The quiet mark on the card the next ask grows from: a check in its corner, in the text color, never an accent. */
function BaseMark() {
  return (
    <span
      aria-hidden
      className="absolute -top-2 -right-2 z-10 grid size-5 place-items-center rounded-full bg-foreground text-background shadow-variants-sm"
    >
      <Check className="size-3" strokeWidth={3} />
    </span>
  );
}
