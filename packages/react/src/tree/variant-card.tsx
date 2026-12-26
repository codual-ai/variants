import type { Variant } from "@codual/variants-core/browser";
import { GitBranch, GitPullRequest } from "lucide-react";
import { Phone } from "../stage/phone.js";
import { PreviewPlaceholder, statusLabel } from "../stage/preview-placeholder.js";
import type { PullRequest, VariantDetails } from "../types.js";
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
  /** None for an original, which isn't one of the variants. */
  readonly place?: string | undefined;
  /** Whether Tab reaches its group's cards on it. */
  readonly isTabStop: boolean;
  readonly size: CardSize;
  /** Puts it on the phone, or beside it while comparing. */
  readonly onPreview: (variantId: string) => void;
}

/** How a card's preview status is said after its name, for screen readers: ", preview on the way". */
function spokenStatus(status: PreviewStatus): string {
  if (status.kind === "ready") return "";
  const words = statusLabel(status).split(" · ")[0] ?? "";
  return `, ${words.replace("…", "").toLowerCase()}`;
}

const endSentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

/** Where the variant went: its pull request, open or merged, or the branch it's saved as; `undefined` for neither. */
type Saved =
  | { readonly kind: "pullRequest"; readonly pullRequest: PullRequest }
  | { readonly kind: "branch"; readonly branch: string };

function readSaved(pullRequest: PullRequest | undefined, branch: string | undefined): Saved | undefined {
  if (pullRequest !== undefined) return { kind: "pullRequest", pullRequest };
  if (branch !== undefined) return { kind: "branch", branch };
  return undefined;
}

/** Where the variant went, in a few words: "PR #12 open", or "Saved as branch design/warm-glow". */
function saySaved(saved: Saved): string {
  if (saved.kind === "branch") return `Saved as branch ${saved.branch}`;
  const { number, state } = saved.pullRequest;
  return `PR #${number} ${state}`;
}

/** The variant's name, the why, and where it went, for its tooltip. */
function describe(name: string, details: VariantDetails | undefined, saved: Saved | undefined): string {
  const about = details?.summary ? `${name}. ${details.summary}` : name;
  return saved === undefined ? about : `${endSentence(about)} ${saySaved(saved)}.`;
}

const MEDIUM = { picture: "200px", placeholder: "phone" } as const;
const FILLED = { picture: "calc((100cqw - 12px) * 844 / 390)", placeholder: "phone" } as const;

/** The card's picture: short under the rounds, to leave them the height, or as wide as its card. */
const SIZES = {
  small: { picture: "88px", placeholder: "card" },
  medium: MEDIUM,
  row: MEDIUM,
  tallRow: FILLED,
  large: FILLED,
} as const;

export type CardSize = keyof typeof SIZES;

/**
 * Whether the cards glide to the one picked, so the browser mustn't jump there first. Compare leaves the phone's card
 * where it is, so then the browser shows the one picked.
 */
export const glides = (size: CardSize, { isComparing }: TreeData) =>
  !isComparing && (size === "row" || size === "tallRow");

/**
 * One variant: its first screen (or its preview status in words) and its name. Clicking it puts it on the
 * phone, or beside it while comparing.
 */
export function VariantCard(props: VariantCardProps) {
  const { data, variant, label, group, place, isTabStop, size, onPreview } = props;
  const { platform, previewing, compared, onLoadAgain } = data;
  const details = data.details[variant.id];
  const status = previewStatus(variant, details, platform);
  const name = nameOf(data, variant.id);
  const isOnPhone = previewing === variant.id;
  const isCompared = compared === variant.id;
  const isDrafting = status.kind === "drafting";
  const saved = readSaved(data.pullRequests[variant.id], data.saved[variant.id]);
  const spokenSaved = saved === undefined ? "" : `, ${saySaved(saved)}`;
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
      <Tooltip content={describe(name, details, saved)}>
        <button
          type="button"
          aria-label={`${[group, label, place].filter(Boolean).join(", ")}${isCompared ? ", compared" : ""}${spokenSaved}${spokenStatus(status)}`}
          aria-pressed={isOnPhone}
          aria-disabled={isDrafting || undefined}
          tabIndex={isTabStop ? 0 : -1}
          data-variant={variant.id}
          onClick={(event) => {
            // Safari doesn't focus a clicked button, and the focused card is the one kept in view. A row glides to it.
            event.currentTarget.focus({ preventScroll: glides(size, data) });
            if (!isDrafting) onPreview(variant.id);
          }}
          className={cn(
            "flex w-full cursor-pointer flex-col rounded-lg text-left",
            size === "tallRow" && "grow",
            FOCUS_RING,
          )}
        >
          <span className="@container relative grid w-full grow place-items-center rounded-md bg-muted py-1">
            <Phone
              platform={platform}
              image={details?.screens[platform]?.[0]?.image ?? null}
              height={SIZES[size].picture}
              alt=""
              placeholder={<PreviewPlaceholder status={status} size={SIZES[size].placeholder} />}
            />
            {saved !== undefined && <SavedMark kind={saved.kind} />}
          </span>
          <span className="mt-1.5 block w-full truncate text-variants-meta font-medium">{label}</span>
        </button>
      </Tooltip>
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

/** The mark in a corner of a card's picture: a pull request icon once it has one, else a branch icon once saved. */
function SavedMark({ kind }: { readonly kind: Saved["kind"] }) {
  const Icon = kind === "pullRequest" ? GitPullRequest : GitBranch;
  return (
    <span className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full border border-border bg-card text-muted-foreground">
      <Icon aria-hidden className="size-3" />
    </span>
  );
}
