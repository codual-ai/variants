import { IMAGE_RULE, type Keep, type Reference, type Selection } from "@codual/variants-core/browser";
import { ArrowUp, ChevronDown, Sparkles } from "lucide-react";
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
import type { AskMode } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import { Tooltip } from "../ui/tooltip.js";
import { ChangingLine } from "./changing-line.js";
import { AddReference, type AskReferences, imageReferences, ReferenceChips } from "./references.js";

const COUNTS = [1, 2, 3, 4, 5] as const;
const ASK_MODES: readonly { readonly value: AskMode; readonly label: string }[] = [
  { value: "explore", label: "Explore" },
  { value: "refine", label: "Refine" },
];

interface ComposerProps {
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
  /** Goes back from a selected part to the whole screen or flow. */
  readonly onClearPart: () => void;
  /** What a whole ask covers here, such as "Whole screen", for going back from a part. */
  readonly wholeScope: string;
  /** Asks with the typed text and the references added to it. */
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
  const { placeholder, askMode, count, onAsk } = props;
  const { references, reading, room, isFull, add, addWhileReading, removeWhere, clear } = props.askReferences;
  const [text, setText] = useState("");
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
  const canSend = props.unavailable === null && typed !== "" && reading === 0;
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    onAsk(
      typed,
      references.map(({ note: _note, ...reference }) => reference),
    );
    setText("");
    clear();
    setRefused(false);
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <form
      aria-label="Ask for variants"
      onSubmit={send}
      onDragOver={(event) => event.preventDefault()}
      onDrop={addPastedOrDropped}
      className="overflow-hidden rounded-xl border border-border bg-background shadow-variants-sm focus-within:ring-2 focus-within:ring-ring"
    >
      {props.children}
      <ReferenceChips references={references} onRemove={(index) => removeWhere((_, at) => at === index)} />
      {isRefused && (
        <p role="alert" className="px-3 pt-2 text-xs text-muted-foreground">
          {IMAGE_RULE}
        </p>
      )}
      <textarea
        ref={props.inputRef}
        rows={1}
        aria-label="Your ask"
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={sendOnEnter}
        onPaste={addPastedOrDropped}
        className="block h-11 w-full resize-none bg-transparent px-3 pt-3 pb-1 text-sm leading-normal outline-none placeholder:truncate placeholder:text-variants-subtle"
      />
      <div className="flex items-center gap-1 px-2">
        <AddReference isFull={isFull} onAdd={(reference) => add([reference])} onFiles={addFiles} />
        {props.onFindInspiration !== undefined && (
          <Tooltip content="Your coding agent finds real examples on the web">
            <Button ref={props.findButtonRef} variant="ghost" size="xs" onClick={props.onFindInspiration}>
              <Sparkles aria-hidden />
              Find inspiration
            </Button>
          </Tooltip>
        )}
      </div>
      <div className="flex items-center gap-1 px-2 pt-1 pb-2">
        <AskModeToggle askMode={askMode} onAskModeChange={props.onAskModeChange} />
        {askMode === "explore" && <CountMenu count={count} onCountChange={props.onCountChange} />}
        <Button
          type="submit"
          size="icon-sm"
          aria-label="Ask"
          disabled={!canSend}
          className="ml-auto rounded-full"
        >
          <ArrowUp aria-hidden />
        </Button>
      </div>
      <ChangingLine
        unavailable={props.unavailable}
        selection={props.selection}
        scope={props.scope}
        wholeScope={props.wholeScope}
        fixed={props.fixed}
        isSelecting={props.isSelecting}
        onClearPart={props.onClearPart}
        onOpenFixed={props.onOpenFixed}
      />
    </form>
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
      className="inline-flex h-8 items-center rounded-md bg-muted p-0.5"
    >
      {ASK_MODES.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className={cn(
            "h-7 cursor-pointer rounded-sm px-2 text-xs font-medium text-muted-foreground hover:text-foreground data-[state=on]:bg-variants-raised data-[state=on]:text-foreground data-[state=on]:shadow-variants-sm",
            FOCUS_RING,
          )}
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
          "inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap hover:bg-accent",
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
