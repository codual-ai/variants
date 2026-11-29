import type { Reference } from "@codual/variants-core/browser";
import { ArrowUp, LoaderCircle, Sparkles, Square } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import type { AskMode } from "../types.js";
import { Button, SEGMENT, SEGMENTS } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import type { AskFind, AskModeControl } from "./ask-box-props.js";
import { AddReference } from "./references.js";
import { STOPPING, type StopControl } from "./running-strip.js";

/**
 * How much of their labels Add image and Find inspiration show, by the width of the ask box's one row of controls:
 * the whole label, a short one ("Image"), or none, leaving the icon with its tooltip and accessible name.
 */
const FULL_LABEL = "hidden @min-[408px]/ask:inline";
const SHORT_LABEL = "hidden @min-[344px]/ask:inline @min-[408px]/ask:hidden";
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
  /** The ask running on this screen, which the send button stops; `null` when none runs. */
  readonly running: StopControl | null;
  readonly canSend: boolean;
  /** Called when one of the controls takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
}

/** The ask box's one row of controls: Explore or Refine, Add image, Find inspiration, then send or Stop. */
export function AskControls({
  mode,
  isFull,
  onAddReference,
  onFiles,
  find,
  running,
  canSend,
  onControlFocus,
}: AskControlsProps) {
  return (
    <div className="@container/ask flex items-center gap-1 px-2 pt-1 pb-2" onFocusCapture={onControlFocus}>
      <AskModeToggle
        askMode={mode.askMode}
        canRefine={mode.canRefine}
        onAskModeChange={mode.onAskModeChange}
      />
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
      {running !== null ? (
        <StopButton running={running} />
      ) : (
        <Button
          type="submit"
          size="icon-sm"
          aria-label="Ask"
          disabled={!canSend}
          className="ml-auto rounded-full"
        >
          <ArrowUp aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** Stops the running ask: a square, then a spinner while it stops. */
function StopButton({ running }: { readonly running: StopControl }) {
  return (
    <Button
      size="icon-sm"
      aria-label={running.isStopping ? STOPPING : "Stop this ask"}
      aria-disabled={running.isStopping || undefined}
      onClick={() => !running.isStopping && running.onStop()}
      className="ml-auto rounded-full"
    >
      {running.isStopping ? (
        <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />
      ) : (
        <Square aria-hidden className="fill-current" />
      )}
    </Button>
  );
}

function AskModeToggle({
  askMode,
  canRefine,
  onAskModeChange,
}: {
  readonly askMode: AskMode;
  readonly canRefine: boolean;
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
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          disabled={option.value === "refine" && !canRefine}
          className={cn(SEGMENT, "px-2 text-variants-meta disabled:cursor-default disabled:opacity-45")}
        >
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
