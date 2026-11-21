import type { Keep } from "@variance/core/browser";
import { ArrowUp, ChevronDown, MousePointer2, Pin, X } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type FormEvent, type KeyboardEvent, type ReactNode, type RefObject, useRef, useState } from "react";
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
const REPEAT_MS = 800;
const ASK_MODES: readonly { readonly value: AskMode; readonly label: string }[] = [
  { value: "explore", label: "Explore" },
  { value: "refine", label: "Refine" },
];

interface ComposerProps {
  /** Why asking isn't possible right now, shown in place of what an ask changes; `null` when it is. */
  readonly unavailable: string | null;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly subject: AskSubject;
  readonly keep: Keep;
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
  /** Asks with the typed text; an empty Explore ask uses a suggestion that fits Keep. */
  readonly onAsk: (text: string) => void;
  readonly onOpenKeep: () => void;
  /** The selected variant's row, shown above the box. */
  readonly children?: ReactNode;
}

/** The one place to ask: what to explore, what it changes, and what Keep holds steady. */
export function Composer(props: ComposerProps) {
  const { subject, keep, placeholder, askMode, count, isSelecting, onClearPart, onAsk, onOpenKeep } = props;
  const [text, setText] = useState("");
  const summary = summarizeAsk(subject, keep);
  const typed = text.trim();
  const canSend =
    props.unavailable === null && summary.kind === "ready" && (askMode === "explore" || typed !== "");
  const lastSentAt = useRef(0);
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    // A double click or a quick second Enter would send twice; the box is empty by then, so it would even
    // send a suggestion. Ignore sends that come right after one.
    const now = Date.now();
    if (now - lastSentAt.current < REPEAT_MS) return;
    lastSentAt.current = now;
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
      className="overflow-hidden rounded-xl border border-border bg-background shadow-variance-sm focus-within:ring-2 focus-within:ring-ring"
    >
      {props.children}
      <textarea
        ref={props.inputRef}
        rows={1}
        aria-label="Your ask"
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={sendOnEnter}
        className="block h-11 w-full resize-none bg-transparent px-3 pt-3 pb-1 text-sm leading-normal outline-none placeholder:truncate placeholder:text-variance-subtle"
      />
      <div className="flex items-center gap-1 px-2 pb-2">
        <span
          className={cn(
            "inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md border px-2 text-xs font-medium whitespace-nowrap",
            isSelecting
              ? "border-dashed border-variance-selection text-variance-selection"
              : "border-border bg-muted",
          )}
        >
          {isSelecting ? (
            <>
              <MousePointer2 aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">Select a section</span>
            </>
          ) : (
            <span className="truncate">{scopeLabel(subject)}</span>
          )}
          {subject.kind === "part" && !isSelecting && (
            <button
              type="button"
              aria-label={`Back to the ${props.wholeScope.toLowerCase()}`}
              onClick={onClearPart}
              className={cn("cursor-pointer rounded text-muted-foreground hover:text-foreground", FOCUS_RING)}
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </span>
        <ToggleGroup.Root
          type="single"
          aria-label="Ask mode"
          value={askMode}
          onValueChange={(value) => {
            const next = ASK_MODES.find((option) => option.value === value);
            if (next !== undefined) props.onAskModeChange(next.value);
          }}
          className="ml-auto inline-flex h-8 items-center rounded-md bg-muted p-0.5"
        >
          {ASK_MODES.map((option) => (
            <ToggleGroup.Item
              key={option.value}
              value={option.value}
              className={cn(
                "h-7 cursor-pointer rounded-sm px-2 text-xs font-medium text-muted-foreground hover:text-foreground data-[state=on]:bg-variance-raised data-[state=on]:text-foreground data-[state=on]:shadow-variance-sm",
                FOCUS_RING,
              )}
            >
              {option.label}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        {askMode === "explore" && <CountMenu count={count} onCountChange={props.onCountChange} />}
        <Button type="submit" size="icon-sm" aria-label="Ask" disabled={!canSend} className="rounded-full">
          <ArrowUp aria-hidden />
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
          "flex w-full cursor-pointer items-center gap-1.5 border-t border-border px-3 py-2 text-left text-xs leading-normal text-muted-foreground hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Pin aria-hidden className="size-3.5 shrink-0" />
        {props.unavailable !== null ? (
          <span>{props.unavailable}</span>
        ) : summary.kind === "blocked" ? (
          <span>Everything is fixed. Free something in Fixed to get variants.</span>
        ) : (
          <span>
            Changing: <span className="text-foreground">{summary.changing}</span>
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
          "inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <span className="text-muted-foreground">Variants:</span>
        {count}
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
              {option} variants
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
