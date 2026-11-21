import type { Keep } from "@variance/core/browser";
import { ArrowUp, ChevronDown, MousePointer2, Pin, X } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type FormEvent, type KeyboardEvent, type ReactNode, useState } from "react";
import { type AskSubject, scopeLabel, suggestedAsk, summarizeAsk } from "../ask-summary.js";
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

const COUNTS = [2, 3, 4, 5] as const;
const ASK_MODES: readonly { readonly value: AskMode; readonly label: string }[] = [
  { value: "explore", label: "Explore" },
  { value: "refine", label: "Refine" },
];

interface ComposerProps {
  readonly subject: AskSubject;
  readonly keep: Keep;
  readonly placeholder: string;
  readonly askMode: AskMode;
  readonly onAskModeChange: (askMode: AskMode) => void;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly onCountChange: (count: number) => void;
  readonly isSelecting: boolean;
  readonly onSelectingChange: (isSelecting: boolean) => void;
  /** Goes back from a selected part to the whole screen or flow. */
  readonly onClearPart: () => void;
  /** What a whole ask covers here, such as "Whole screen", for going back from a part. */
  readonly wholeScope: string;
  /** Asks with the typed text; an empty Explore ask uses a suggestion that fits Keep. */
  readonly onAsk: (text: string) => void;
  readonly onOpenKeep: () => void;
  /** The selected variant's row, shown above the box. */
  readonly children?: ReactNode;
}

/** The one place to ask: what to explore, what it changes, and what Keep holds steady. */
export function Composer(props: ComposerProps) {
  const {
    subject,
    keep,
    placeholder,
    askMode,
    count,
    isSelecting,
    onSelectingChange,
    onClearPart,
    onAsk,
    onOpenKeep,
  } = props;
  const [text, setText] = useState("");
  const summary = summarizeAsk(subject, keep);
  const typed = text.trim();
  const canSend = summary.kind === "ready" && (askMode === "explore" || typed !== "");
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    onAsk(typed || suggestedAsk(subject, keep));
    setText("");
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
      className="overflow-hidden rounded-xl border border-input bg-background shadow-[0_1px_2px_rgb(0_0_0/.04),0_4px_12px_rgb(0_0_0/.05)] focus-within:ring-3 focus-within:ring-ring/25"
    >
      {props.children}
      <textarea
        rows={1}
        aria-label="Your ask"
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={sendOnEnter}
        className="block h-11 w-full resize-none bg-transparent px-3 pt-[11px] pb-1 text-[13.5px] leading-normal outline-none placeholder:truncate placeholder:text-variance-subtle"
      />
      <div className="flex items-center gap-0.5 px-2 pt-1 pb-2">
        <span className="inline-flex h-[26px] items-center gap-1.5 rounded-md border border-border bg-muted px-[7px] text-xs font-medium whitespace-nowrap">
          {scopeLabel(subject)}
          {subject.kind === "part" && (
            <button
              type="button"
              aria-label={`Back to the ${props.wholeScope.toLowerCase()}`}
              onClick={onClearPart}
              className={cn("cursor-pointer rounded text-muted-foreground hover:text-foreground", FOCUS_RING)}
            >
              <X aria-hidden className="size-3" />
            </button>
          )}
        </span>
        <button
          type="button"
          aria-label="Select a part"
          title="Select a part"
          aria-pressed={isSelecting}
          onClick={() => onSelectingChange(!isSelecting)}
          className={cn(
            "grid size-[26px] cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground",
            FOCUS_RING,
          )}
        >
          <MousePointer2 aria-hidden className="size-3.5" />
        </button>
        <ToggleGroup.Root
          type="single"
          aria-label="Ask mode"
          value={askMode}
          onValueChange={(value) => {
            const next = ASK_MODES.find((option) => option.value === value);
            if (next !== undefined) props.onAskModeChange(next.value);
          }}
          className="ml-auto inline-flex rounded-md border border-border bg-muted p-0.5"
        >
          {ASK_MODES.map((option) => (
            <ToggleGroup.Item
              key={option.value}
              value={option.value}
              className={cn(
                "h-5 cursor-pointer rounded px-1.5 text-[11.5px] font-medium text-muted-foreground hover:text-foreground data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs",
                FOCUS_RING,
              )}
            >
              {option.label}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        {askMode === "explore" && <CountMenu count={count} onCountChange={props.onCountChange} />}
        <Button
          type="submit"
          variant="primary"
          aria-label="Ask"
          disabled={!canSend}
          className="ml-1 size-7 rounded-full p-0"
        >
          <ArrowUp aria-hidden className="size-4" />
        </Button>
      </div>
      <button
        type="button"
        onClick={onOpenKeep}
        aria-label={
          summary.kind === "blocked"
            ? "Everything is fixed. Set Fixed"
            : `Changing: ${summary.changing}. Set Fixed`
        }
        className={cn(
          "flex w-full cursor-pointer items-center gap-1.5 border-t border-border px-3 py-2 text-left text-[11px] leading-[1.45] text-muted-foreground hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Pin aria-hidden className="size-3 shrink-0" />
        {summary.kind === "blocked" ? (
          <span>Everything is fixed. Free something in Fixed to get variants.</span>
        ) : (
          <span>
            <b className="font-medium text-foreground">Changing:</b> {summary.changing}
          </span>
        )}
      </button>
    </form>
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
          "inline-flex h-6 cursor-pointer items-center gap-0.5 rounded-md px-1.5 font-mono text-xs font-medium hover:bg-accent",
          FOCUS_RING,
        )}
      >
        {count}
        <ChevronDown aria-hidden className="size-3 text-muted-foreground" />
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
            <DropdownMenuRadioItem key={option} value={String(option)} className="py-1.5">
              {option} variants
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
