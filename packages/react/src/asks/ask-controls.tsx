import type { Reference } from "@codual/variants-core/browser";
import { ArrowUp, LoaderCircle, Sparkles } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import type { ReactNode } from "react";
import type { AskMode } from "../types.js";
import { Button, SEGMENT, SEGMENT_IN_ASK, SEGMENTS } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import type { AskFind, AskModeControl } from "./ask-box-props.js";
import { AddReference } from "./references.js";

/**
 * How much of their labels Add image and Find inspiration show, by the width of the ask box's one row of controls:
 * the whole label, a short one ("Image"), or none, leaving the icon with its tooltip and accessible name. Each leaves
 * room for all of them beside "Queue ↑".
 */
const FULL_LABEL = "hidden @min-[472px]/ask:inline";
const SHORT_LABEL = "hidden @min-[416px]/ask:inline @min-[472px]/ask:hidden";
const ASK_MODES: readonly { readonly value: AskMode; readonly label: string }[] = [
  { value: "explore", label: "Explore" },
  { value: "refine", label: "Refine" },
];

interface AskControlsProps {
  readonly mode: AskModeControl;
  /** Whether the ask holds as many references as it can. */
  readonly isFull: boolean;
  readonly onAddReference: (reference: Reference) => void;
  readonly onFiles: (files: FileList) => void;
  readonly find: AskFind;
  /** Whether what's sent joins the queue, as the send button says. */
  readonly isQueuing: boolean;
  /** Whether an ask is on its way, so the send button spins in place of its arrow. */
  readonly isSending: boolean;
  readonly canSend: boolean;
  /** Called when one of the controls takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
  /** A host's own control, first in the row. */
  readonly accessory?: ReactNode;
}

/** The ask box's one row of controls: Explore or Refine, Add image, Find inspiration, then send, or "Queue ↑". */
export function AskControls({
  mode,
  isFull,
  onAddReference,
  onFiles,
  find,
  isQueuing,
  isSending,
  canSend,
  onControlFocus,
  accessory,
}: AskControlsProps) {
  return (
    <div className="@container/ask flex items-center gap-1 px-2 pt-1 pb-2" onFocusCapture={onControlFocus}>
      {accessory}
      <AskModeToggle askMode={mode.askMode} onAskModeChange={mode.onAskModeChange} />
      <AddReference
        isFull={isFull}
        onAdd={onAddReference}
        onFiles={onFiles}
        label={<ResponsiveLabel full="Add image" short="Image" />}
      />
      {find.onOpen !== undefined && (
        <Tooltip content="Your coding agent finds real examples on the web">
          <Button
            ref={find.buttonRef}
            variant="ghost"
            size="xs"
            aria-label="Find inspiration"
            onClick={find.onOpen}
          >
            <Sparkles aria-hidden />
            <ResponsiveLabel full="Find inspiration" short="Inspiration" />
          </Button>
        </Tooltip>
      )}
      <Button
        type="submit"
        data-variants-part={isQueuing ? "queue" : "send"}
        size={isQueuing ? "sm" : "icon-sm"}
        aria-label={isQueuing ? "Queue" : "Ask"}
        disabled={!canSend}
        aria-busy={isSending || undefined}
        className={cn("ml-auto rounded-full", isQueuing && "@max-[300px]/ask:w-8 @max-[300px]/ask:px-0")}
      >
        {isQueuing && <span className="hidden @min-[300px]/ask:inline">Queue</span>}
        {isSending ? (
          <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
        ) : (
          <ArrowUp aria-hidden />
        )}
      </Button>
    </div>
  );
}

function AskModeToggle({
  askMode,
  onAskModeChange,
}: {
  readonly askMode: AskMode;
  readonly onAskModeChange: (askMode: AskMode) => void;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label="Explore or Refine"
      value={askMode}
      onValueChange={(value) => {
        const next = ASK_MODES.find((option) => option.value === value);
        if (next !== undefined) onAskModeChange(next.value);
      }}
      className={SEGMENTS}
    >
      {ASK_MODES.map((option) => (
        <ToggleGroup.Item key={option.value} value={option.value} className={cn(SEGMENT, SEGMENT_IN_ASK)}>
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

/** A control's label, whole or short as there is room, or none; the control names itself with `aria-label`. */
function ResponsiveLabel({ full, short }: { readonly full: string; readonly short: string }) {
  return (
    <>
      <span aria-hidden className={FULL_LABEL}>
        {full}
      </span>
      <span aria-hidden className={SHORT_LABEL}>
        {short}
      </span>
    </>
  );
}
