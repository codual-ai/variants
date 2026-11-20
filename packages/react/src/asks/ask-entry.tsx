import type { Variant } from "@variance/core/browser";
import { Check, ChevronRight, Info, LoaderCircle } from "lucide-react";
import { useId } from "react";
import { scopeOf } from "../ask-rounds.js";
import { keepReceipt } from "../ask-summary.js";
import type { Ask, VariantDetails } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { isSkipped } from "../variant-state.js";

interface AskEntryProps {
  readonly ask: Ask;
  readonly variants: ReadonlyMap<string, Variant>;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly previewing: string;
  readonly onPreview: (variantId: string) => void;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}

const plural = (count: number) => `${count} ${count === 1 ? "variant" : "variants"}`;

/** One ask: folded to a line, or open with a line per variant to preview and what Keep held. */
export function AskEntry({ ask, variants, details, previewing, onPreview, isOpen, onToggle }: AskEntryProps) {
  const bodyId = useId();
  const made = ask.variants.flatMap((id) => {
    const variant = variants.get(id);
    return variant === undefined ? [] : [variant];
  });
  const shown = made.filter((variant) => !isSkipped(variant));
  const reasons = made.flatMap((variant) =>
    variant.status.state === "failed" || variant.status.state === "rejected" ? [variant.status.reason] : [],
  );
  const isWorking = ask.seconds === null;
  const time = isWorking ? "" : `${ask.seconds}s`;
  const receipt = isWorking ? null : keepReceipt(ask.selection, ask.keep);
  const selected = ask.selection.kind === "part" ? ask.selection.screen : undefined;
  const regions =
    Object.values(details[ask.from]?.screens ?? {})
      .flat()
      .find((screen) => screen?.id === selected)?.regions ?? [];

  return (
    <section aria-label={ask.text} className="rounded-[10px] border border-border">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={bodyId}
        onClick={onToggle}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-[10px] text-left",
          isOpen ? "px-3 pt-2.5" : "h-[34px] pr-2.5 pl-2 hover:bg-accent",
          FOCUS_RING,
        )}
      >
        {!isOpen && <ChevronRight aria-hidden className="size-[13px] shrink-0 text-muted-foreground" />}
        <span
          className={cn(
            "truncate",
            isOpen ? "text-[13.5px] font-semibold tracking-tight" : "text-[12.5px] font-medium",
          )}
        >
          {ask.text}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[11.5px] whitespace-nowrap text-muted-foreground">
          {isWorking ? (
            <>
              <LoaderCircle aria-hidden className="size-3 animate-spin" />
              Making {plural(ask.variants.length)}…
            </>
          ) : isOpen ? (
            <span className="font-mono">{time}</span>
          ) : (
            `· ${plural(shown.length)} · ${time}`
          )}
        </span>
      </button>
      {isOpen && (
        <div id={bodyId} className="px-3 pb-2.5">
          <p className="pt-0.5 text-[11.5px] text-muted-foreground">
            {scopeOf(ask.selection, regions)} · from {details[ask.from]?.name ?? ask.from}
          </p>
          <ul className="mt-2 flex flex-col gap-0.5">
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
          {reasons.length > 0 && <SkippedNote reasons={reasons} />}
          {receipt !== null && (
            <p className="mt-2 flex items-center gap-1.5 border-t border-border pt-2 text-[11.5px]">
              <Check aria-hidden className="size-3 shrink-0 text-variance-success" strokeWidth={2.6} />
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

/** "• Name: design words", which previews the variant; a muted placeholder until it has a picture. */
function VariantLine({ variant, place, details, isPreviewing, onPreview }: VariantLineProps) {
  const { state } = variant.status;
  if (state === "drafting" || state === "accepted") {
    return (
      <li className="animate-pulse px-2 py-1 text-[12.5px] text-muted-foreground">
        Variant {place} on the way…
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
          "flex w-full cursor-pointer gap-2 rounded-md px-2 py-1 text-left text-[12.5px] leading-snug hover:bg-accent aria-pressed:bg-muted aria-pressed:ring-1 aria-pressed:ring-border",
          FOCUS_RING,
        )}
      >
        <span aria-hidden className="text-muted-foreground">
          •
        </span>
        <span>
          <b className="font-semibold">{details?.name ?? variant.id}</b>
          <span className="text-muted-foreground">: {details?.summary}</span>
        </span>
      </button>
    </li>
  );
}

/** "1 skipped", with why on hover or focus. */
function SkippedNote({ reasons }: { readonly reasons: readonly string[] }) {
  return (
    <p className="mt-1 flex items-center gap-1 px-2 text-[11.5px] text-muted-foreground">
      {reasons.length} skipped
      <Tooltip content={reasons.join(" ")}>
        <button
          type="button"
          aria-label="Why skipped"
          className={cn("cursor-help rounded-full text-muted-foreground hover:text-foreground", FOCUS_RING)}
        >
          <Info aria-hidden className="size-3" />
        </button>
      </Tooltip>
    </p>
  );
}
