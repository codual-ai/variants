import type { Variant } from "@codual/variants-core/browser";
import { Check, ChevronRight, LoaderCircle } from "lucide-react";
import { useId } from "react";
import { fixedReceipt, scopeLabel } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import type { Ask, VariantDetails } from "../types.js";
import { Badge } from "../ui/badge.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { canPreview } from "../variant-state.js";

interface AskEntryProps {
  readonly ask: ShownAsk;
  readonly variants: ReadonlyMap<string, Variant>;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly previewing: string;
  readonly onPreview: (variantId: string) => void;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}

const plural = (count: number) => `${count} ${count === 1 ? "variant" : "variants"}`;

/** Why an ask came back short, in plain words that never say a variant failed. */
const ENDED_LINES: Readonly<Record<NonNullable<Ask["ended"]>, string>> = {
  exhausted:
    "These are the design directions that fit what you’ve fixed. Free something in Fixed to explore more.",
  interrupted: "Stopped early. Ask again to continue.",
};

/** "Making 3 variants…", then "2 ready · 1 drafting": progress toward the count, never what went wrong. */
function progress(ready: number, wanted: number): string {
  if (ready === 0) return `Making ${plural(wanted)}…`;
  return ready < wanted ? `${ready} ready · ${wanted - ready} drafting` : `${ready} ready`;
}

/** One ask: folded to a line, or open with a line per variant to preview and what stayed fixed. */
export function AskEntry({ ask, variants, details, previewing, onPreview, isOpen, onToggle }: AskEntryProps) {
  const bodyId = useId();
  const shown = ask.variants.flatMap((id) => {
    const variant = variants.get(id);
    return variant === undefined ? [] : [variant];
  });
  const ready = shown.filter(canPreview).length;
  const isWorking = ask.seconds === null;
  const time = isWorking ? "" : `${ask.seconds}s`;
  const receipt = isWorking ? null : fixedReceipt(ask.selection, ask.keep);
  const selected = ask.selection.kind === "part" ? ask.selection.screen : undefined;
  const regions =
    Object.values(details[ask.from]?.screens ?? {})
      .flat()
      .find((screen) => screen?.id === selected)?.regions ?? [];

  return (
    <section
      aria-label={ask.text}
      className="rounded-lg border border-border bg-background shadow-variants-sm"
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? bodyId : undefined}
        onClick={onToggle}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-lg text-left",
          isOpen ? "px-4 pt-3" : "h-10 px-3 hover:bg-accent",
          FOCUS_RING,
        )}
      >
        {!isOpen && <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
        <span className={cn("truncate", isOpen ? "text-sm font-semibold" : "text-sm")}>{ask.text}</span>
        <span className="ml-auto flex shrink-0 items-center text-xs whitespace-nowrap text-muted-foreground">
          {isWorking ? (
            <Badge>
              <LoaderCircle aria-hidden className="animate-spin" />
              {progress(ready, ask.wanted)}
            </Badge>
          ) : isOpen ? (
            time
          ) : (
            `· ${plural(shown.length)} · ${time}`
          )}
        </span>
      </button>
      {isOpen && (
        <div id={bodyId} className="px-4 pb-3">
          <p className="pt-0.5 text-xs text-muted-foreground">
            {scopeLabel(ask.selection, regions)} · from {details[ask.from]?.name ?? ask.from}
          </p>
          <ul className="-mx-2 mt-2 flex flex-col gap-0.5">
            {shown.map((variant, index) => (
              <VariantLine
                key={variant.id}
                variant={variant}
                place={index + 1}
                details={details[variant.id]}
                isPreviewing={previewing === variant.id}
                onPreview={onPreview}
              />
            ))}
          </ul>
          {!isWorking && ask.ended !== undefined && (
            <p className="mt-2 text-xs text-muted-foreground">{ENDED_LINES[ask.ended]}</p>
          )}
          {receipt !== null && (
            <p className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
              <Check aria-hidden className="size-3.5 shrink-0 text-variants-success" />
              {receipt}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

interface VariantLineProps {
  readonly variant: Variant;
  readonly place: number;
  readonly details: VariantDetails | undefined;
  readonly isPreviewing: boolean;
  readonly onPreview: (variantId: string) => void;
}

/** "• Name: what it bets on", which previews the variant; a muted "Drafting variant 2…" until it can. */
function VariantLine({ variant, place, details, isPreviewing, onPreview }: VariantLineProps) {
  if (!canPreview(variant)) {
    return (
      <li className="flex items-center gap-2 px-2 py-1 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden className="size-3.5 shrink-0 animate-spin" />
        Drafting variant {place}…
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-pressed={isPreviewing}
        onClick={() => onPreview(variant.id)}
        className={cn(
          "flex w-full cursor-pointer gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent aria-pressed:bg-muted",
          FOCUS_RING,
        )}
      >
        <span aria-hidden className="text-muted-foreground">
          •
        </span>
        <span>
          <span className="font-medium">{details?.name ?? variant.id}</span>
          {details?.summary ? <span className="text-muted-foreground">: {details.summary}</span> : null}
        </span>
      </button>
    </li>
  );
}
