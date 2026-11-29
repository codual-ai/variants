import type { Variant } from "@codual/variants-core/browser";
import { Check, ChevronLeft, ChevronRight, CircleCheck, Ellipsis, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { UsedVariant } from "../types.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import { Tooltip } from "../ui/tooltip.js";
import { canPreview, type PreviewStatus } from "../variant-state.js";

const COPIED_MS = 1500;
const WAIT_FOR_PREVIEW = "Wait for the preview to apply it";
const NO_PREVIEW = "No preview. Check the code changes before applying it.";
const WAIT_TO_CONTINUE = "Wait for it to be drafted to continue from it";
const CHIP = "h-7 rounded-full px-3 text-variants-meta";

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

export interface VariantActionsProps {
  readonly variant: Variant;
  /** Its name, said with its place in its round for screen readers. */
  readonly name: string;
  /** Any variant's name, for the one already in your code. */
  readonly nameOf: (variantId: string) => string;
  readonly status: PreviewStatus;
  readonly used: UsedVariant | null;
  readonly action: VariantAction;
  /** Where its code changes can be read; absent when the source can't say. */
  readonly diffUrl: string | undefined;
  readonly onUse: () => void;
  /** Whether the next ask grows from it. */
  readonly isBase: boolean;
  /** Makes it the variant the next ask grows from. */
  readonly onContinue: () => void;
  /** Puts the files back; absent when the source can't. */
  readonly onUndo: (() => void) | undefined;
  /** Draws its preview again from scratch; absent when the source can't. */
  readonly onRedraw: (() => void) | undefined;
  /** Its place in its round; `null` when it is alone there. */
  readonly siblings: Siblings | null;
}

/**
 * What you can do with the variant on the phone, under its name in Details: step through its round, Continue and
 * Apply to code with its options beside them, then what applying did, or why it failed.
 */
export function VariantActions(props: VariantActionsProps) {
  const { variant, name, nameOf, used, action, siblings } = props;
  const isUsed = used !== null && used.variant === variant.id;
  return (
    <div className="flex flex-col gap-2">
      {siblings !== null && <SiblingStepper name={name} siblings={siblings} />}
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <ContinueChip {...props} />
          {!isUsed && <ApplyChip {...props} />}
        </div>
        <VariantOptions branch={variant.branch} diffUrl={props.diffUrl} onRedraw={props.onRedraw} />
      </div>
      {isUsed && (
        <UsedLine
          name={name}
          used={used}
          replaced={used.replaced === undefined ? undefined : nameOf(used.replaced)}
          onUndo={props.onUndo}
          isUndoing={isBusy(action, "undo")}
        />
      )}
      {used !== null && !isUsed && (
        <p className="text-variants-meta text-muted-foreground">{replacesLine(nameOf(used.variant))}</p>
      )}
      {action.kind === "failed" && (
        <p role="alert" className="text-variants-meta text-muted-foreground">
          {action.reason}
        </p>
      )}
    </div>
  );
}

/** What applying does to the variant already in your code, or did: "Replaces Sets parted by gaps, applied earlier". */
const replacesLine = (earlier: string) => `Replaces ${earlier}, applied earlier`;

const isBusy = (action: VariantAction, kind: "use" | "undo") =>
  action.kind === "busy" && action.action === kind;

/** Continue, which makes the variant on the phone the one the next ask grows from; on that one, says so. */
function ContinueChip({ variant, isBase, onContinue }: VariantActionsProps) {
  if (isBase) {
    return (
      <Button variant="outline" aria-disabled className={cn(CHIP, "shrink-0")}>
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
      className={cn(CHIP, "shrink-0 self-start")}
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
function SiblingStepper({ name, siblings }: { readonly name: string; readonly siblings: Siblings }) {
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

/** Apply to code: waits for the real preview, takes one click, and says so while it works. */
function ApplyChip({ status, action, onUse }: VariantActionsProps) {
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
      className={cn(CHIP, "shrink-0")}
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
function UsedLine({ name, used, replaced, onUndo, isUndoing }: UsedLineProps) {
  const files = used.files === undefined ? "" : ` · ${used.files} ${used.files === 1 ? "file" : "files"}`;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-variants-meta">
      <CircleCheck aria-hidden className="size-4 shrink-0 text-variants-success" />
      <span>
        <span className="font-medium">{name}</span> is now in your code{files}
      </span>
      {replaced !== undefined && <span className="text-muted-foreground">{replacesLine(replaced)}</span>}
      <a
        href={used.diffUrl}
        target="_blank"
        rel="noreferrer"
        className="shrink-0 font-medium underline decoration-input underline-offset-4 hover:decoration-foreground"
      >
        See changes
      </a>
      {used.canUndo && onUndo !== undefined && (
        <Button
          variant="ghost"
          size="xs"
          aria-disabled={isUndoing || undefined}
          onClick={() => !isUndoing && onUndo()}
        >
          {isUndoing && <LoaderCircle aria-hidden className="animate-spin" />}
          Undo
        </Button>
      )}
    </p>
  );
}

/** Variant options: see its code changes, draw its preview again, or copy its branch's name. */
function VariantOptions({
  branch,
  diffUrl,
  onRedraw,
}: {
  readonly branch: string;
  readonly diffUrl: string | undefined;
  readonly onRedraw: (() => void) | undefined;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copy]);
  const copyBranch = async () => {
    try {
      await navigator.clipboard.writeText(branch);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Variant options">
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        {diffUrl !== undefined && (
          <DropdownMenuItem asChild>
            <a href={diffUrl} target="_blank" rel="noreferrer">
              See changes
            </a>
          </DropdownMenuItem>
        )}
        {onRedraw !== undefined && (
          <DropdownMenuItem onSelect={onRedraw}>Draw preview again</DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={(event) => {
            // Stays open so "Copied" shows.
            event.preventDefault();
            void copyBranch();
          }}
        >
          <span className="flex min-w-0 flex-col">
            Copy branch name
            <span className="truncate font-mono text-variants-meta text-muted-foreground">{branch}</span>
          </span>
          <span aria-live="polite" className="ml-auto shrink-0 text-variants-meta text-muted-foreground">
            {copy === "copied" && "Copied"}
            {copy === "failed" && "Can’t copy"}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
