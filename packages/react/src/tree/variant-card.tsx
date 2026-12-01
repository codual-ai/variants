import type { Variant } from "@codual/variants-core/browser";
import { Check, RotateCw } from "lucide-react";
import { Phone } from "../stage/phone.js";
import { PreviewPlaceholder, statusLabel } from "../stage/preview-placeholder.js";
import type { VariantDetails } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { type PreviewStatus, previewStatus } from "../variant-state.js";
import { nameOf, type TreeData } from "./tree-data.js";

interface VariantCardProps {
  readonly data: TreeData;
  readonly variant: Variant;
  /** What it's called in its group: its name, or "Original". */
  readonly label: string;
  /** Where it sits, for screen readers: "Round 2", "1 of 3". */
  readonly group: string;
  readonly place: string;
  /** Whether Tab reaches its group's cards on it. */
  readonly isTabStop: boolean;
  readonly size: keyof typeof SIZES;
}

/** How a card says, for screen readers, that the next ask grows from it. */
const CONTINUING = ", continuing from this";

/** How a card's preview status is said after its name, for screen readers: ", preview on the way". */
function spokenStatus(status: PreviewStatus): string {
  if (status.kind === "ready") return "";
  const words = statusLabel(status).split(" · ")[0] ?? "";
  return `, ${words.replace("…", "").toLowerCase()}`;
}

/** The variant's name and the why, for its tooltip. */
const describe = (name: string, details: VariantDetails | undefined) =>
  details?.summary ? `${name}. ${details.summary}` : name;

/** The card's picture: short enough that three cards fit across the column, or as wide as its card. */
const SIZES = {
  small: { picture: "128px", placeholder: "card" },
  large: { picture: "calc((100cqw - 12px) * 844 / 390)", placeholder: "phone" },
} as const;

/**
 * One variant: its first screen (or its preview status in words) and its name. Clicking it puts it on the
 * phone; a failed preview has its own Try again.
 */
export function VariantCard(props: VariantCardProps) {
  const { data, variant, label, group, place, isTabStop, size } = props;
  const { platform, previewing, base, onPreview, onRetryPreview } = data;
  const details = data.details[variant.id];
  const status = previewStatus(variant, details, platform);
  const name = nameOf(data, variant.id);
  const continuing = base === variant.id ? CONTINUING : "";
  const isOnPhone = previewing === variant.id;
  const isDrafting = status.kind === "drafting";
  const canRetry = status.kind === "failed" && onRetryPreview !== undefined;
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-lg border border-border bg-card p-1.5 transition-colors hover:border-input",
        isOnPhone && "border-foreground outline outline-foreground hover:border-foreground",
      )}
    >
      {isOnPhone && <OnPhoneCheck />}
      <Tooltip content={describe(name, details)}>
        <button
          type="button"
          aria-label={`${group}, ${label}, ${place}${spokenStatus(status)}${continuing}`}
          aria-pressed={isOnPhone}
          aria-disabled={isDrafting || undefined}
          tabIndex={isTabStop ? 0 : -1}
          data-variant={variant.id}
          onClick={() => !isDrafting && onPreview(variant.id)}
          className={cn("block w-full cursor-pointer rounded-lg text-left", FOCUS_RING)}
        >
          <span className="@container grid place-items-center rounded-md bg-muted py-1">
            <Phone
              platform={platform}
              image={details?.screens[platform]?.[0]?.image ?? null}
              height={SIZES[size].picture}
              alt=""
              placeholder={
                <PreviewPlaceholder
                  status={status}
                  size={SIZES[size].placeholder}
                  // A small failed card only has room for Try again.
                  showsLabel={size === "large" || !canRetry}
                />
              }
            />
          </span>
          <span className="mt-1.5 block truncate text-variants-meta font-medium">{label}</span>
        </button>
      </Tooltip>
      {canRetry && (
        <Button
          variant="outline"
          size="xs"
          aria-label={`Try again: ${name}, ${group}`}
          onClick={() => onRetryPreview(variant.id)}
          className="mt-1.5 self-start"
        >
          <RotateCw aria-hidden />
          Try again
        </Button>
      )}
    </div>
  );
}

/** The check in a corner of the card the phone shows. */
function OnPhoneCheck() {
  return (
    <span
      role="img"
      aria-label="On phone"
      className="pointer-events-none absolute top-2.5 right-2.5 z-10 grid size-5 place-items-center rounded-full border border-foreground bg-card text-foreground"
    >
      <Check aria-hidden className="size-3" strokeWidth={3} />
    </span>
  );
}
