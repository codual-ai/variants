import { LoaderCircle } from "lucide-react";
import type { Ref } from "react";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { COPY_RESULT, useCopy } from "../ui/use-copy.js";
import type { PreviewStatus } from "../variant-state.js";
import { unless } from "./round-actions.js";

const WAIT_FOR_PREVIEW = "Wait for the preview to save it";
const REDO_TIP = "Makes another take on this design. This one stays.";
const COMPARE_TIP = "Puts another design beside this one.";
const CHOOSING_TIP = "Press again to leave.";
/** A button above the phone. */
export const BAR_BUTTON = "h-8 rounded-md px-3 text-variants-meta";
const NO_PREVIEW = "No preview. Check the code changes before saving it.";

/** What happened to the last Save as branch of the variant on the phone. */
export type VariantAction =
  | { readonly kind: "idle" }
  | { readonly kind: "busy" }
  | { readonly kind: "failed"; readonly reason: string };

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

/** Why Save as branch waits, or a note when the preview failed; nothing once it is ready. */
function tipFor(status: PreviewStatus): string | undefined {
  if (status.kind === "ready") return undefined;
  return status.kind === "failed" ? NO_PREVIEW : WAIT_FOR_PREVIEW;
}

/** Marks Save as branch and Copy branch, where the keyboard goes back to from the toast about them. */
const SAVE_BUTTON = { "data-variants-save": "" } as const;
export const SAVE_BUTTON_SELECTOR = "[data-variants-save]";

interface SaveChipProps {
  readonly status: PreviewStatus;
  readonly action: VariantAction;
  readonly onUse: () => void;
}

/** Save as branch: waits for the real preview, takes one click, and says so while it works. */
export function SaveChip({ status, action, onUse }: SaveChipProps) {
  const isWaiting = status.kind !== "ready" && status.kind !== "failed";
  const isSaving = action.kind === "busy";
  const tip = tipFor(status);
  const button = (
    <Button
      {...SAVE_BUTTON}
      aria-disabled={isWaiting || isSaving || undefined}
      onClick={() => {
        if (!isWaiting && !isSaving) onUse();
      }}
      className={BAR_BUTTON}
    >
      {isSaving && <LoaderCircle aria-hidden className="animate-spin" />}
      {isSaving ? "Saving…" : "Save as branch"}
    </Button>
  );
  return tip === undefined ? button : <Tooltip content={tip}>{button}</Tooltip>;
}

/** Copy branch, for a variant saved as one: copies the branch's name, and says for a moment whether it could. */
export function CopyBranchButton({ branch }: { readonly branch: string }) {
  const { state, copy } = useCopy(branch);
  return (
    <Button {...SAVE_BUTTON} variant="outline" onClick={copy} className={BAR_BUTTON}>
      <span aria-live="polite">{COPY_RESULT[state] || "Copy branch"}</span>
    </Button>
  );
}
