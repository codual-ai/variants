import type { Variant } from "@codual/variants-core/browser";
import { Check } from "lucide-react";
import { Phone } from "../stage/phone.js";
import { PreviewPlaceholder, statusLabel } from "../stage/preview-placeholder.js";
import type { VariantDetails } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { StarButton } from "../ui/star-button.js";
import { Tooltip } from "../ui/tooltip.js";
import { canPreview, type PreviewStatus, previewStatus } from "../variant-state.js";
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

/** How a card's preview status is said after its name, for screen readers: ", preview on the way". */
function spokenStatus(status: PreviewStatus): string {
  if (status.kind === "ready") return "";
  const words = statusLabel(status).split(" · ")[0] ?? "";
  return `, ${words.replace("…", "").toLowerCase()}`;
}

/** The variant's name and the why, for its tooltip. */
const describe = (name: string, details: VariantDetails | undefined) =>
  details?.summary ? `${name}. ${details.summary}` : name;

/** The card's picture: short under the rounds, to leave them the height, or as wide as its card. */
const SIZES = {
  small: { picture: "88px", placeholder: "card" },
  large: { picture: "calc((100cqw - 12px) * 844 / 390)", placeholder: "phone" },
} as const;

/**
 * One variant: its first screen (or its preview status in words) and its name. Clicking it puts it on the
 * phone, or beside it while comparing; its star leaves the phone as it is.
 */
export function VariantCard(props: VariantCardProps) {
  const { data, variant, label, group, place, isTabStop, size } = props;
  const { platform, previewing, compared, stars, onPreview, onLoadAgain } = data;
  const details = data.details[variant.id];
  const status = previewStatus(variant, details, platform);
  const name = nameOf(data, variant.id);
  const isOnPhone = previewing === variant.id;
  const isCompared = compared === variant.id;
  const isDrafting = status.kind === "drafting";
  const canLoadAgain = status.kind === "failed" && status.canLoadAgain && onLoadAgain !== undefined;
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-lg border border-border bg-card p-1.5 transition-colors hover:border-input",
        isOnPhone && "border-foreground outline outline-foreground hover:border-foreground",
        isCompared &&
          "border-dashed border-foreground outline outline-dashed outline-foreground hover:border-foreground",
      )}
    >
      {isOnPhone && <OnPhoneCheck />}
      <Tooltip content={describe(name, details)}>
        <button
          type="button"
          aria-label={`${group}, ${label}, ${place}${isCompared ? ", compared" : ""}${spokenStatus(status)}`}
          aria-pressed={isOnPhone}
          aria-disabled={isDrafting || undefined}
          tabIndex={isTabStop ? 0 : -1}
          data-variant={variant.id}
          onClick={(event) => {
            // Safari doesn't focus a clicked button, and the focused card is the one kept in view.
            event.currentTarget.focus();
            if (!isDrafting) onPreview(variant.id);
          }}
          className={cn("block w-full cursor-pointer rounded-lg text-left", FOCUS_RING)}
        >
          <span className="@container grid place-items-center rounded-md bg-muted py-1">
            <Phone
              platform={platform}
              image={details?.screens[platform]?.[0]?.image ?? null}
              height={SIZES[size].picture}
              alt=""
              placeholder={<PreviewPlaceholder status={status} size={SIZES[size].placeholder} />}
            />
          </span>
          <span className="mt-1.5 block truncate text-variants-meta font-medium">{label}</span>
        </button>
      </Tooltip>
      {variant.id in data.saved && (
        <p className="mt-0.5 text-variants-caption text-muted-foreground">● Saved as branch</p>
      )}
      {stars !== null && variant.parent !== null && canPreview(variant) && (
        <StarButton
          name={name}
          isStarred={stars.starred.has(variant.id)}
          onToggle={() => stars.toggle(variant.id, name)}
          className="absolute top-2 right-2 z-10 bg-card"
        />
      )}
      {canLoadAgain && (
        <Button
          variant="outline"
          size="xs"
          aria-label={`Load again: ${name}, ${group}`}
          onClick={() => onLoadAgain(variant.id)}
          className="mt-1.5 self-start"
        >
          Load again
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
      className="pointer-events-none absolute top-2.5 left-2.5 z-10 grid size-5 place-items-center rounded-full border border-foreground bg-card text-foreground"
    >
      <Check aria-hidden className="size-3" strokeWidth={3} />
    </span>
  );
}
