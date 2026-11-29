import type { Variant } from "@codual/variants-core/browser";
import { ChevronDown, ChevronRight, LoaderCircle } from "lucide-react";
import { quoted } from "../ask-rounds.js";
import { namesLine } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantDetails } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { canPreview } from "../variant-state.js";
import { FOLDED_HEIGHT, LABEL_HEIGHT } from "./round-layout.js";

/** What a round's label says, in parts, so the ask can be cut short before anything else. */
export interface RoundWords {
  /** "Round 5", or "Refine". */
  readonly round: string;
  /** What was asked: "Design directions", or the typed ask. */
  readonly text: string;
  readonly isTyped: boolean;
  /** The name of the variant it grew from. */
  readonly from: string;
}

interface RoundRowProps {
  readonly ask: ShownAsk;
  readonly words: RoundWords;
  readonly top: number;
  readonly width: number;
  readonly isOpen: boolean;
  /** Whether a line runs to it from the card it grew from, which then names the source instead of the label. */
  readonly hasLine: boolean;
  readonly onToggle: () => void;
  readonly variants: readonly Variant[];
  readonly details: Readonly<Record<string, VariantDetails>>;
}

/** "1 of 3 ready" while a round is still being made; nothing once it is done. */
const roundStatus = (ask: ShownAsk, variants: readonly Variant[]) =>
  ask.seconds === null ? `${variants.filter(canPreview).length} of ${ask.wanted} ready` : "";

/**
 * A round's label, which folds and unfolds it: "Round 5 · Design directions · from Warm glow table".
 * Folded, it is one short row that names its variants.
 */
export function RoundRow(props: RoundRowProps) {
  const { ask, words, top, width, isOpen, hasLine, onToggle, variants, details } = props;
  const status = roundStatus(ask, variants);
  const from = `from ${words.from}`;
  const full = [words.round, quoted(words.text, words.isTyped), from, status]
    .filter((part) => part !== "")
    .join(" · ");
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  const names = namesLine(
    variants.filter(canPreview).map((variant) => details[variant.id]?.name ?? variant.id),
  );
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-label={full}
      title={full}
      onClick={onToggle}
      style={isOpen ? { top, maxWidth: width, height: LABEL_HEIGHT } : { top, width, height: FOLDED_HEIGHT }}
      className={cn(
        "absolute left-0 flex cursor-pointer items-center gap-2 rounded-md text-left text-variants-meta text-muted-foreground hover:text-foreground",
        isOpen ? "bg-background pr-2" : "border border-border bg-card px-2 hover:border-input",
        FOCUS_RING,
      )}
    >
      <Chevron aria-hidden className="size-3.5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <LabelLine ask={ask} words={words} from={hasLine ? null : from} status={status} />
        {!isOpen && names !== "" && <span className="truncate">{names}</span>}
      </span>
    </button>
  );
}

interface LabelLineProps {
  readonly ask: ShownAsk;
  readonly words: RoundWords;
  /** "from Warm glow table", or `null` when a line already shows it. */
  readonly from: string | null;
  readonly status: string;
}

/** The round, what was asked, where it grew from and its status; only the ask is ever cut short. */
function LabelLine({ ask, words, from, status }: LabelLineProps) {
  return (
    <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
      <span className="shrink-0 font-medium text-foreground">{words.round}</span>
      <Dot />
      <span className="min-w-0 truncate">{quoted(words.text, words.isTyped)}</span>
      {from !== null && (
        <>
          <Dot />
          <span className="shrink-0">{from}</span>
        </>
      )}
      {status !== "" && (
        <>
          <Dot />
          <span className="inline-flex shrink-0 items-center gap-1">
            {ask.seconds === null && (
              <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:hidden" />
            )}
            {status}
          </span>
        </>
      )}
    </span>
  );
}

const Dot = () => (
  <span aria-hidden className="shrink-0">
    ·
  </span>
);
