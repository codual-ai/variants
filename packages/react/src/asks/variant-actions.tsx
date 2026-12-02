import { CircleCheck, LoaderCircle } from "lucide-react";
import type { Ref } from "react";
import type { UsedVariant } from "../types.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { LINK } from "../ui/link.js";
import { Tooltip } from "../ui/tooltip.js";
import type { PreviewStatus } from "../variant-state.js";
import { unless } from "./round-actions.js";

const WAIT_FOR_PREVIEW = "Wait for the preview to apply it";
const REDO_TIP = "Makes another take on this design. This one stays.";
const COMPARE_TIP = "Puts another design beside this one.";
const CHOOSING_TIP = "Press again to leave.";
/** A button above the phone. */
export const BAR_BUTTON = "h-8 rounded-md px-3 text-variants-meta";
const NO_PREVIEW = "No preview. Check the code changes before applying it.";

/** What happened to the last Apply to code or Undo of the variant on the phone. */
export type VariantAction =
  | { readonly kind: "idle" }
  | { readonly kind: "busy"; readonly action: "use" | "undo" }
  | { readonly kind: "failed"; readonly reason: string };

/** What applying does to the variant already in your code, or did: "Replaces Sets parted by gaps, applied earlier". */
export const replacesLine = (earlier: string) => `Replaces ${earlier}, applied earlier`;

export const isBusy = (action: VariantAction, kind: "use" | "undo") =>
  action.kind === "busy" && action.action === kind;

export interface RedoProps {
  /** Why it's off: an action is on its way, the queue is full, or the variant is still drafting; `null` when it's on. */
  readonly off: string | null;
  readonly onRedo: () => void;
}

/** Redo: one click asks for another take on the variant on the phone; its tooltip says so, or why it's off. */
export function RedoButton({ off, onRedo }: RedoProps) {
  return (
    <Tooltip content={off ?? REDO_TIP}>
      <Button variant="outline" {...unless(off, onRedo)} className={BAR_BUTTON}>
        Redo
      </Button>
    </Tooltip>
  );
}

export interface CompareButtonProps {
  /** Whether it waits for another design to be clicked. */
  readonly isChoosing: boolean;
  /** Why it's off: there's no other design; `null` when it's on. */
  readonly off: string | null;
  readonly onToggle: () => void;
  readonly ref: Ref<HTMLButtonElement>;
}

/** Compare: the next design clicked goes beside the one on the phone; pressed again before that, it leaves. */
export function CompareButton({ isChoosing, off, onToggle, ref }: CompareButtonProps) {
  return (
    <Tooltip content={off ?? (isChoosing ? CHOOSING_TIP : COMPARE_TIP)}>
      <Button
        ref={ref}
        variant="outline"
        aria-pressed={isChoosing}
        {...unless(off, onToggle)}
        className={cn(BAR_BUTTON, "aria-pressed:border-foreground aria-pressed:bg-accent")}
      >
        {isChoosing ? "Click another design" : "Compare"}
      </Button>
    </Tooltip>
  );
}

/** Why Apply to code waits, or a note when the preview failed; nothing once it is ready. */
function tipFor(status: PreviewStatus): string | undefined {
  if (status.kind === "ready") return undefined;
  return status.kind === "failed" ? NO_PREVIEW : WAIT_FOR_PREVIEW;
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
