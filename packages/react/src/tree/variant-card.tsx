import type { Platform, Variant } from "@codual/variants-core/browser";
import { Check, RotateCw } from "lucide-react";
import { PreviewPlaceholder, statusLabel } from "../stage/preview-placeholder.js";
import type { VariantDetails } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { type PreviewStatus, previewStatus } from "../variant-state.js";
import { Thumb } from "./thumb.js";
import { VersionList } from "./version-list.js";
import { CONTINUING, type Version } from "./versions.js";

interface VariantCardProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  /** Where it sits, for screen readers: "Round 2", 1 of 3. */
  readonly round: string;
  readonly place: number;
  readonly of: number;
  /** Whether the phone shows it or one of its versions. */
  readonly isOnPhone: boolean;
  /** Whether Tab reaches its round's cards on it. */
  readonly isTabStop: boolean;
  /** Its Refines, listed under its name. */
  readonly versions: readonly Version[];
  readonly byId: ReadonlyMap<string, Variant>;
  /** The variant on the phone, and the one asks grow from. */
  readonly previewing: string;
  readonly base: string;
  /** How many rounds grew from it, all the way down. */
  readonly roundsBelow: number;
  readonly onPreview: (variantId: string) => void;
  /** Draws its preview again; without it, a failed preview offers nothing to do. */
  readonly onRetry: ((variantId: string) => void) | undefined;
  /** Opens the rounds that grew from it in the tree. */
  readonly onShowGrown: () => void;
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

/** The card's picture: three cards fit across the column. */
const THUMB_HEIGHT = "150px";

const grewLine = (count: number) => (count === 1 ? "1 round grew from it" : `${count} rounds grew from it`);

/**
 * One variant in the selected round: its first screen (or its preview status in words), its name, its versions,
 * and how many rounds grew from it. Clicking it puts it on the phone; a failed preview has its own Try again.
 */
export function VariantCard(props: VariantCardProps) {
  const { variant, details, platform, isOnPhone, onPreview, onRetry } = props;
  const isPreviewing = props.previewing === variant.id;
  const isBase = props.base === variant.id;
  const status = previewStatus(variant, details, platform);
  const name = details?.name ?? variant.id;
  const label = `${props.round}, ${name}, ${props.place} of ${props.of}${spokenStatus(status)}${isBase ? CONTINUING : ""}`;
  const isDrafting = status.kind === "drafting";
  const canRetry = status.kind === "failed" && onRetry !== undefined;
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-xl border border-border bg-card p-2 transition-colors hover:border-input",
        isOnPhone && "border-foreground outline outline-foreground hover:border-foreground",
      )}
    >
      {isOnPhone && <OnPhoneBadge />}
      <Tooltip content={describe(name, details)}>
        <button
          type="button"
          aria-label={label}
          aria-pressed={isPreviewing}
          aria-disabled={isDrafting || undefined}
          tabIndex={props.isTabStop ? 0 : -1}
          data-variant={variant.id}
          onClick={() => !isDrafting && onPreview(variant.id)}
          className={cn("block w-full cursor-pointer rounded-lg text-left", FOCUS_RING)}
        >
          <span className="grid place-items-center rounded-lg bg-muted py-2">
            <Thumb
              details={details}
              platform={platform}
              height={THUMB_HEIGHT}
              placeholder={<PreviewPlaceholder status={status} size="card" showsLabel={!canRetry} />}
            />
          </span>
          <span className="mt-2 line-clamp-2 block text-variants-meta font-medium break-words">{name}</span>
        </button>
      </Tooltip>
      {canRetry && (
        <Button
          variant="outline"
          size="xs"
          aria-label={`Try again: ${name}`}
          onClick={() => onRetry(variant.id)}
          className="mt-1.5 self-start"
        >
          <RotateCw aria-hidden />
          Try again
        </Button>
      )}
      {props.versions.length > 0 && (
        <VersionList
          design={variant}
          versions={props.versions}
          byId={props.byId}
          previewing={props.previewing}
          base={props.base}
          onPreview={onPreview}
          className="mt-1.5"
        />
      )}
      {props.roundsBelow > 0 && (
        <button
          type="button"
          onClick={props.onShowGrown}
          className={cn(
            "mt-0.5 cursor-pointer self-start rounded-sm text-left text-variants-caption text-muted-foreground underline underline-offset-2 hover:text-foreground",
            FOCUS_RING,
          )}
        >
          {grewLine(props.roundsBelow)}
        </button>
      )}
    </div>
  );
}

/** "✓ On phone", on the card the phone shows. */
function OnPhoneBadge() {
  return (
    <span className="absolute -top-2.5 right-2 z-10 inline-flex items-center gap-0.5 rounded-full bg-foreground px-2 py-px text-variants-caption font-medium text-background">
      <Check aria-hidden className="size-3" strokeWidth={3} />
      On phone
    </span>
  );
}
