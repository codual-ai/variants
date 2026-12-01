import type { Variant } from "@codual/variants-core/browser";
import { Check, RotateCw } from "lucide-react";
import { Phone } from "../stage/phone.js";
import { PreviewPlaceholder, statusLabel } from "../stage/preview-placeholder.js";
import type { VariantDetails } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { type PreviewStatus, previewStatus } from "../variant-state.js";
import { OnPhone } from "./on-phone.js";
import { roundsBelow } from "./outline.js";
import { nameOf, type TreeData } from "./tree-data.js";
import { VersionList } from "./version-list.js";
import { CONTINUING } from "./versions.js";

interface VariantCardProps {
  readonly data: TreeData;
  readonly variant: Variant;
  /** Where it sits, for screen readers: "Round 2", "1 of 3". */
  readonly round: string;
  readonly place: string;
  /** Whether Tab reaches its round's cards on it. */
  readonly isTabStop: boolean;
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
const THUMB_HEIGHT = "128px";

const followUpsLine = (count: number) => (count === 1 ? "1 follow-up" : `${count} follow-ups`);

/**
 * One variant in the selected round: its first screen (or its preview status in words), its name, its versions,
 * and how many rounds grew from it. Clicking it puts it on the phone; a failed preview has its own Try again.
 */
export function VariantCard(props: VariantCardProps) {
  const { data, variant, round, place, isTabStop, onShowGrown } = props;
  const { platform, previewing, base, onPreview, onRetryPreview } = data;
  const details = data.details[variant.id];
  const status = previewStatus(variant, details, platform);
  const name = nameOf(data, variant.id);
  const continuing = base === variant.id ? CONTINUING : "";
  const isOnPhone = data.shownDesign === variant.id;
  const versions = data.versions.of.get(variant.id) ?? [];
  // Your current screen's are the whole tree.
  const followUps = variant.id === data.root.id ? 0 : roundsBelow(data.outline, variant.id);
  const isDrafting = status.kind === "drafting";
  const canRetry = status.kind === "failed" && onRetryPreview !== undefined;
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-lg border border-border bg-card p-1.5 transition-colors hover:border-input",
        isOnPhone && "border-foreground outline outline-foreground hover:border-foreground",
      )}
    >
      {isOnPhone && (
        <OnPhone className="absolute -top-2.5 right-2 z-10 bg-card px-2">
          <Check aria-hidden className="size-3" strokeWidth={3} />
        </OnPhone>
      )}
      <Tooltip content={describe(name, details)}>
        <button
          type="button"
          aria-label={`${round}, ${name}, ${place}${spokenStatus(status)}${continuing}`}
          aria-pressed={previewing === variant.id}
          aria-disabled={isDrafting || undefined}
          tabIndex={isTabStop ? 0 : -1}
          data-variant={variant.id}
          onClick={() => !isDrafting && onPreview(variant.id)}
          className={cn("block w-full cursor-pointer rounded-lg text-left", FOCUS_RING)}
        >
          <span className="grid place-items-center rounded-md bg-muted py-1">
            <Phone
              platform={platform}
              image={details?.screens[platform]?.[0]?.image ?? null}
              height={THUMB_HEIGHT}
              alt=""
              placeholder={<PreviewPlaceholder status={status} size="card" showsLabel={!canRetry} />}
            />
          </span>
          <span className="mt-1.5 block truncate text-variants-meta font-medium">{name}</span>
        </button>
      </Tooltip>
      {canRetry && (
        <Button
          variant="outline"
          size="xs"
          aria-label={`Try again: ${name}`}
          onClick={() => onRetryPreview(variant.id)}
          className="mt-1.5 self-start"
        >
          <RotateCw aria-hidden />
          Try again
        </Button>
      )}
      {versions.length > 0 && (
        <VersionList
          design={variant}
          versions={versions}
          byId={data.byId}
          previewing={previewing}
          base={base}
          onPreview={onPreview}
          look="row"
          className="mt-0.5"
        />
      )}
      {followUps > 0 && (
        <button
          type="button"
          aria-label={`${followUpsLine(followUps)} to ${name}`}
          onClick={onShowGrown}
          className={cn(
            "min-h-6 cursor-pointer self-start rounded-sm text-left text-variants-caption text-muted-foreground underline underline-offset-2 hover:text-foreground",
            FOCUS_RING,
          )}
        >
          {followUpsLine(followUps)}
        </button>
      )}
    </div>
  );
}
