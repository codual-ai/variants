import type { Variant } from "@codual/variants-core/browser";
import { Check, ChevronLeft, ChevronRight, CircleCheck, LoaderCircle } from "lucide-react";
import type { UsedVariant } from "../types.js";
import { Button } from "../ui/button.js";
import { LINK } from "../ui/link.js";
import { Tooltip } from "../ui/tooltip.js";
import { canPreview, type PreviewStatus } from "../variant-state.js";

const WAIT_FOR_PREVIEW = "Wait for the preview to apply it";
const NO_PREVIEW = "No preview. Check the code changes before applying it.";
const WAIT_TO_CONTINUE = "Wait for it to be drafted to continue from it";
/** A button above the phone. */
const BAR_BUTTON = "h-8 rounded-md px-3 text-variants-meta";

/** The variant's place among its round's variants, and the way to step to the ones beside it. */
export interface Siblings {
  readonly place: number;
  readonly of: number;
  /** Absent at the first. */
  readonly onPrevious: (() => void) | undefined;
  /** Absent at the last. */
  readonly onNext: (() => void) | undefined;
}

/** What happened to the last Apply to code or Undo of the variant on the phone. */
export type VariantAction =
  | { readonly kind: "idle" }
  | { readonly kind: "busy"; readonly action: "use" | "undo" }
  | { readonly kind: "failed"; readonly reason: string };

/** What applying does to the variant already in your code, or did: "Replaces Sets parted by gaps, applied earlier". */
export const replacesLine = (earlier: string) => `Replaces ${earlier}, applied earlier`;

export const isBusy = (action: VariantAction, kind: "use" | "undo") =>
  action.kind === "busy" && action.action === kind;

interface ContinueChipProps {
  readonly variant: Variant;
  /** Whether the next ask grows from it. */
  readonly isBase: boolean;
  readonly onContinue: () => void;
}

/** Continue, which makes the variant on the phone the one the next ask grows from; on that one, says so. */
export function ContinueChip({ variant, isBase, onContinue }: ContinueChipProps) {
  if (isBase) {
    return (
      <Button variant="outline" aria-disabled className={BAR_BUTTON}>
        <Check aria-hidden />
        Continuing from this
      </Button>
    );
  }
  return <ContinueButton isReady={canPreview(variant)} onContinue={onContinue} />;
}

/** "Continue", which makes the variant on the phone the base; it waits for a variant still being drafted. */
export function ContinueButton({
  isReady,
  onContinue,
}: {
  readonly isReady: boolean;
  readonly onContinue: () => void;
}) {
  const chip = (
    <Button
      aria-disabled={!isReady || undefined}
      onClick={() => isReady && onContinue()}
      className={BAR_BUTTON}
    >
      Continue
    </Button>
  );
  return isReady ? chip : <Tooltip content={WAIT_TO_CONTINUE}>{chip}</Tooltip>;
}

/** Why Apply to code waits, or a note when the preview failed; nothing once it is ready. */
function tipFor(status: PreviewStatus): string | undefined {
  if (status.kind === "ready") return undefined;
  return status.kind === "failed" ? NO_PREVIEW : WAIT_FOR_PREVIEW;
}

/** "‹ 2 of 3 ›": steps to the variant beside it in its round, as [ and ] do; says where it landed. */
export function SiblingStepper({ name, siblings }: { readonly name: string; readonly siblings: Siblings }) {
  const { place, of, onPrevious, onNext } = siblings;
  return (
    <span className="-ml-2 flex items-center text-variants-meta text-muted-foreground">
      <Tooltip content="Previous variant · [">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous variant"
          aria-disabled={onPrevious === undefined || undefined}
          onClick={() => onPrevious?.()}
        >
          <ChevronLeft aria-hidden />
        </Button>
      </Tooltip>
      <span aria-live="polite" className="tabular-nums">
        <span className="sr-only">{name}, </span>
        {place} of {of}
      </span>
      <Tooltip content="Next variant · ]">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next variant"
          aria-disabled={onNext === undefined || undefined}
          onClick={() => onNext?.()}
        >
          <ChevronRight aria-hidden />
        </Button>
      </Tooltip>
    </span>
  );
}

interface ApplyChipProps {
  readonly status: PreviewStatus;
  readonly action: VariantAction;
  readonly onUse: () => void;
}

/** Apply to code: waits for the real preview, takes one click, and says so while it works. */
export function ApplyChip({ status, action, onUse }: ApplyChipProps) {
  const isWaiting = status.kind !== "ready" && status.kind !== "failed";
  const isUsing = isBusy(action, "use");
  const tip = tipFor(status);
  const button = (
    <Button
      variant="outline"
      aria-disabled={isWaiting || isUsing || undefined}
      onClick={() => {
        if (!isWaiting && !isUsing) onUse();
      }}
      className={BAR_BUTTON}
    >
      {isUsing && <LoaderCircle aria-hidden className="animate-spin" />}
      {isUsing ? "Applying…" : "Apply to code"}
    </Button>
  );
  return tip === undefined ? button : <Tooltip content={tip}>{button}</Tooltip>;
}

interface UsedLineProps {
  readonly name: string;
  readonly used: UsedVariant;
  /** The name of the variant it replaced in the code, which Undo puts back. */
  readonly replaced: string | undefined;
  readonly onUndo: (() => void) | undefined;
  readonly isUndoing: boolean;
}

/**
 * "Warm glow table is now in your code · 3 files · See changes · Undo", with "Replaces Sets parted by gaps, applied
 * earlier" when it took another's place, which Undo puts back.
 */
export function UsedLine({ name, used, replaced, onUndo, isUndoing }: UsedLineProps) {
  const files = used.files === undefined ? "" : ` · ${used.files} ${used.files === 1 ? "file" : "files"}`;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 text-variants-meta">
      <CircleCheck aria-hidden className="size-4 shrink-0 text-variants-success" />
      <span className="wrap-anywhere">
        <span className="font-medium">{name}</span> is now in your code{files}
      </span>
      {replaced !== undefined && <span className="text-muted-foreground">{replacesLine(replaced)}</span>}
      <a href={used.diffUrl} target="_blank" rel="noreferrer" className={LINK}>
        See changes
      </a>
      {used.canUndo && onUndo !== undefined && (
        <Button
          variant="ghost"
          size="xs"
          aria-disabled={isUndoing || undefined}
          onClick={() => !isUndoing && onUndo()}
          className="h-6"
        >
          {isUndoing && <LoaderCircle aria-hidden className="animate-spin" />}
          Undo
        </Button>
      )}
    </p>
  );
}
