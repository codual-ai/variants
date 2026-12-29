import { RefreshCw } from "lucide-react";
import type { Ref } from "react";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import { unless } from "./round-actions.js";

/** A button above the phone. */
export const BAR_BUTTON = "h-8 rounded-md px-3 text-variants-meta";

export interface RedoProps {
  /** Why it's off: the queue is full, or the variant is still drafting; `null` when it's on. */
  readonly off: string | null;
  /** Whether Codual is taking the last action, so it's off for a moment, saying nothing. */
  readonly isWaiting: boolean;
  readonly onRedo: () => void;
}

const REDO_TIP = "Makes another take on this design. This one stays.";

/** Redo: one click asks for another take on the variant on the phone; its tooltip says so, or the reason it's off. */
export function RedoButton({ off, isWaiting, onRedo }: RedoProps) {
  return (
    <Tooltip content={off ?? REDO_TIP}>
      <Button variant="outline" {...unless(isWaiting || off !== null, onRedo)} className={BAR_BUTTON}>
        Redo
      </Button>
    </Tooltip>
  );
}

const REBUILD_TIP = "Rebuild app. For a preview that looks out of date.";

/** Rebuild app: builds the user's app again, for a change Codual can't see, and draws the previews inside it. */
export function RebuildButton({ onRebuildApp }: { readonly onRebuildApp: () => void }) {
  return (
    <Tooltip content={REBUILD_TIP}>
      <Button
        variant="ghost"
        aria-label="Rebuild app"
        onClick={onRebuildApp}
        className={cn(BAR_BUTTON, "w-8 px-0")}
      >
        <RefreshCw aria-hidden className="size-3.5" />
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

const COMPARE_TIP = "Puts another design beside this one.";
const CHOOSING_TIP = "Press again to leave.";

/** Compare: the next design clicked goes beside the one on the phone; pressed again before that, it leaves. */
export function CompareButton({ isChoosing, off, onToggle, ref }: CompareButtonProps) {
  return (
    <Tooltip content={off ?? (isChoosing ? CHOOSING_TIP : COMPARE_TIP)}>
      <Button
        ref={ref}
        variant="outline"
        aria-pressed={isChoosing}
        {...unless(off !== null, onToggle)}
        className={cn(BAR_BUTTON, "aria-pressed:border-foreground aria-pressed:bg-accent")}
      >
        {isChoosing ? "Click another design" : "Compare"}
      </Button>
    </Tooltip>
  );
}
