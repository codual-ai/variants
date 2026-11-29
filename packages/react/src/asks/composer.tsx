import { IMAGE_RULE, type Keep, type Reference, type Selection } from "@codual/variants-core/browser";
import { ArrowUp, ChevronDown, LoaderCircle, Sparkles, Square, X } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import {
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useState,
} from "react";
import { variantCount } from "../ask-summary.js";
import { fixedLabels, QUICK_ASKS, type QuickAsk } from "../fixed.js";
import type { AskMode } from "../types.js";
import { Button, FOCUS_RING, SEGMENT, SEGMENTS } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import { Tooltip } from "../ui/tooltip.js";
import type { SelectedArea } from "./area-ask.js";
import { type AskDraft, quickPreset } from "./ask-draft.js";
import { ChangingLine } from "./changing-line.js";
import { AddReference, type AskReferences, imageReferences, ReferenceChips } from "./references.js";
import { STOPPING, type StopControl } from "./running-strip.js";

const COUNTS = [1, 2, 3, 4, 5] as const;
const WAIT_OR_STOP = "Wait for this ask to finish, or stop it.";
const NOTE_PLACEHOLDER = "Add a note (optional)…";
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

interface ComposerProps {
  /** What is in the box: typed words, or a chip's ask filled in. */
  readonly draft: AskDraft;
  /** The chips offered above the box; none hides the row. */
  readonly quickAsks: readonly QuickAsk[];
  /** The name of the base, which asks grow from: a variant's, or "your current screen". */
  readonly fromName: string;
  /** Whether there is a base to refine; before you continue from a variant, only Explore. */
  readonly canRefine: boolean;
  /** The ask running on this screen, which the send button stops whatever is typed. */
  readonly running: StopControl | null;
  /** Called when one of the box's controls takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
  /** An ask was just sent and hasn't shown yet, so nothing sends again. */
  readonly isSending: boolean;
  /** Why asking isn't possible right now, shown in place of what an ask changes; `null` when it is. */
  readonly unavailable: string | null;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  /** What the ask is about: the selected part, or the whole screen or flow. */
  readonly selection: Selection;
  /** The selection in words, such as "Whole screen" or "Plans". */
  readonly scope: string;
  readonly fixed: Keep;
  readonly placeholder: string;
  readonly askMode: AskMode;
  readonly onAskModeChange: (askMode: AskMode) => void;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly onCountChange: (count: number) => void;
  readonly isSelecting: boolean;
  /** The selected part, when it's placed on the preview. */
  readonly area: SelectedArea | undefined;
  /** Goes back from a selected part to the whole screen or flow. */
  readonly onClearPart: () => void;
  /** What a whole ask covers here, such as "Whole screen", for going back from a part. */
  readonly wholeScope: string;
  /** Asks with the box's text and the references added to it; a chip's ask carries its preset in `draft`. */
  readonly onAsk: (text: string, references: readonly Reference[]) => void;
  readonly onOpenFixed: () => void;
  readonly askReferences: AskReferences;
  /** Opens Find inspiration; without it, the user's coding agent can't search and the button is hidden. */
  readonly onFindInspiration?: () => void;
  /** Where focus goes back to when Find inspiration closes. */
  readonly findButtonRef: RefObject<HTMLButtonElement | null>;
  /** What shows above the box: why the last action failed, and the selected variant's row. */
  readonly children?: ReactNode;
}

/** The one place to ask: what to explore, what it changes, and what stays fixed. */
export function Composer(props: ComposerProps) {
  const { placeholder, askMode, count, onAsk, draft, running } = props;
  const { references, reading, room, isFull, add, addWhileReading, removeWhere, clear } = props.askReferences;
  const { text, setText, preset } = draft;
  const [isRefused, setRefused] = useState(false);
  const addFiles = (list: FileList) => {
    const files = [...list].slice(0, room);
    setRefused(files.length < list.length);
    if (files.length === 0) return;
    void addWhileReading(files.length, imageReferences(files))
      .then((read) => {
        if (read.length < files.length) setRefused(true);
      })
      .catch(() => setRefused(true));
  };
  const addPastedOrDropped = (event: ClipboardEvent | DragEvent) => {
    const files = "clipboardData" in event ? event.clipboardData.files : event.dataTransfer.files;
    if (files.length === 0) return;
    event.preventDefault();
    addFiles(files);
  };
  const typed = text.trim();
  const isQuick = preset !== null && preset.quickAsk !== null;
  const canSend =
    props.unavailable === null &&
    running === null &&
    !props.isSending &&
    (typed !== "" || isQuick) &&
    reading === 0;
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    onAsk(
      typed,
      references.map(({ note: _note, ...reference }) => reference),
    );
    draft.clear();
    clear();
    setRefused(false);
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape" && preset !== null) {
      event.preventDefault();
      event.stopPropagation();
      draft.unfill();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <>
      {props.quickAsks.length > 0 && (
        <QuickAskChips
          quickAsks={props.quickAsks}
          fromName={props.fromName}
          onFill={(quickAsk) => {
            draft.fill(quickPreset(quickAsk));
            props.onAskModeChange("explore");
            props.inputRef.current?.focus();
          }}
        />
      )}
      <form
        aria-label="Ask for variants"
        onSubmit={send}
        onDragOver={(event) => event.preventDefault()}
        onDrop={addPastedOrDropped}
        className="overflow-hidden rounded-xl border border-border bg-background shadow-variants-sm focus-within:ring-2 focus-within:ring-ring"
      >
        {props.children}
        <FromLine
          askMode={askMode}
          fromName={props.fromName}
          count={count}
          onCountChange={props.onCountChange}
        />
        {preset !== null && (
          <PresetTag
            label={preset.label}
            description={
              preset.quickAsk === null
                ? null
                : `${QUICK_ASKS[preset.quickAsk].makes} from ${props.fromName}. Starts when you send.`
            }
            onRemove={() => {
              draft.unfill();
              props.inputRef.current?.focus();
            }}
          />
        )}
        <ReferenceChips references={references} onRemove={(index) => removeWhere((_, at) => at === index)} />
        {isRefused && (
          <p role="alert" className="px-3 pt-2 text-variants-meta text-muted-foreground">
            {IMAGE_RULE}
          </p>
        )}
        <textarea
          ref={props.inputRef}
          aria-label="Your ask"
          placeholder={isQuick ? NOTE_PLACEHOLDER : placeholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={sendOnEnter}
          onPaste={addPastedOrDropped}
          className="block max-h-40 min-h-16 w-full resize-none overflow-y-auto bg-transparent px-3 pt-3 pb-1 text-variants-body outline-none field-sizing-content placeholder:text-variants-subtle"
        />
        <div
          className="@container/ask flex items-center gap-1 px-2 pt-1 pb-2"
          onFocusCapture={props.onControlFocus}
        >
          <AskModeToggle
            askMode={askMode}
            canRefine={props.canRefine}
            onAskModeChange={props.onAskModeChange}
          />
          <AddReference
            isFull={isFull}
            onAdd={(reference) => add([reference])}
            onFiles={addFiles}
            label={<ResponsiveLabel full="Add image" short="Image" />}
          />
          {props.onFindInspiration !== undefined && (
            <Tooltip content="Your coding agent finds real examples on the web">
              <Button
                ref={props.findButtonRef}
                variant="ghost"
                size="xs"
                aria-label="Find inspiration"
                onClick={props.onFindInspiration}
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
        <ChangingLine
          unavailable={props.unavailable ?? (running === null ? null : WAIT_OR_STOP)}
          selection={props.selection}
          scope={props.scope}
          wholeScope={props.wholeScope}
          fixed={preset?.fixed ?? props.fixed}
          isSelecting={props.isSelecting}
          area={props.area}
          onClearPart={props.onClearPart}
          onOpenFixed={props.onOpenFixed}
        />
      </form>
    </>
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

/** What a chip does, for its tooltip. */
function chipTip(quickAsk: QuickAsk, fromName: string): string {
  const { makes, fixed } = QUICK_ASKS[quickAsk];
  return `${makes} from ${fromName}, keeping ${fixedLabels(fixed).join(", ").toLowerCase()}.`;
}

/** "Try: Design directions · More like this": each fills the box, and only sending starts it. */
function QuickAskChips({
  quickAsks,
  fromName,
  onFill,
}: {
  readonly quickAsks: readonly QuickAsk[];
  readonly fromName: string;
  readonly onFill: (quickAsk: QuickAsk) => void;
}) {
  return (
    <fieldset className="mb-2 flex flex-wrap items-center gap-2 text-variants-meta">
      <legend className="float-left mr-1 text-muted-foreground">Try:</legend>
      {quickAsks.map((quickAsk) => (
        <Tooltip key={quickAsk} content={chipTip(quickAsk, fromName)}>
          <Button variant="outline" size="xs" className="rounded-full" onClick={() => onFill(quickAsk)}>
            {QUICK_ASKS[quickAsk].text}
          </Button>
        </Tooltip>
      ))}
    </fieldset>
  );
}

/** The chip filled into the box, with what it will do, which × or Escape removes. */
function PresetTag({
  label,
  description,
  onRemove,
}: {
  readonly label: string;
  readonly description: string | null;
  readonly onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-1 px-3 pt-3">
      <span className="inline-flex h-6 items-center gap-1 self-start rounded-md bg-muted pr-1 pl-2 text-variants-meta font-medium">
        {label}
        <button
          type="button"
          aria-label={`Remove ${label}`}
          onClick={onRemove}
          className={cn("grid size-5 cursor-pointer place-items-center rounded hover:bg-accent", FOCUS_RING)}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </span>
      {description !== null && <p className="text-variants-meta text-muted-foreground">{description}</p>}
    </div>
  );
}

interface FromLineProps {
  readonly askMode: AskMode;
  readonly fromName: string;
  readonly count: number;
  readonly onCountChange: (count: number) => void;
}

/** What the next ask grows from: "Explore from Warm glow table · 3 variants", or "Refine Warm glow table". */
function FromLine({ askMode, fromName, count, onCountChange }: FromLineProps) {
  return (
    <div className="flex h-8 min-w-0 items-center gap-1 px-3 pt-2 text-variants-meta text-muted-foreground">
      <span className="min-w-0 truncate">
        {askMode === "refine" ? "Refine " : "Explore from "}
        <span className="font-medium text-foreground">{fromName}</span>
      </span>
      {askMode === "explore" && (
        <>
          <span aria-hidden>·</span>
          <CountMenu count={count} onCountChange={onCountChange} />
        </>
      )}
    </div>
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

function CountMenu({
  count,
  onCountChange,
}: {
  readonly count: number;
  readonly onCountChange: (count: number) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Variants per ask: ${count}`}
        className={cn(
          "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1 text-variants-meta font-medium whitespace-nowrap text-foreground hover:bg-accent",
          FOCUS_RING,
        )}
      >
        {variantCount(count)}
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-28">
        <DropdownMenuRadioGroup
          value={String(count)}
          onValueChange={(value) => {
            const next = COUNTS.find((option) => String(option) === value);
            if (next !== undefined) onCountChange(next);
          }}
        >
          {COUNTS.map((option) => (
            <DropdownMenuRadioItem key={option} value={String(option)}>
              {variantCount(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
