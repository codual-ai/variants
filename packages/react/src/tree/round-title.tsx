import { ChevronDown, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { askText, roundLabel } from "../ask-rounds.js";
import { variantCount } from "../ask-summary.js";
import { askedAt } from "../asked-at.js";
import { QueueButtons } from "../asks/queue-buttons.js";
import { RoundActionButtons } from "../asks/round-actions.js";
import { SentReferences } from "../asks/sent-references.js";
import type { ShownAsk } from "../shown-asks.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { HIDDEN_WHEN_NARROWEST } from "../ui/narrow.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";
import { askTitle, fromName, roundStatus, type TreeData } from "./tree-data.js";

interface RoundTitleProps {
  readonly data: TreeData;
  readonly ask: ShownAsk;
  /** Put before the round's buttons, such as "3 versions". */
  readonly start?: ReactNode;
  /** Put at the end, such as the expand button. */
  readonly end: ReactNode;
}

/**
 * "Round 1: Make the table calm · 3 variants", which opens the whole ask, then Ask again and Edit, or a queued ask's
 * buttons, and what goes at the end.
 */
export function RoundTitle({ data, ask, start, end }: RoundTitleProps) {
  const actions = data.roundActions(ask);
  const status = roundStatus(data, ask);
  const isCounted = ask.mode === "explore" && status === "" && !ask.isQueued;
  const count = isCounted ? variantCount(ask.variants.length) : "";
  return (
    <TitleRow
      end={
        <>
          {start}
          {ask.isQueued ? (
            <QueueButtons ask={ask} actions={data.queueActions(ask)} />
          ) : (
            <RoundActionButtons {...actions} />
          )}
          {end}
        </>
      }
    >
      <h3 className="flex min-w-0 items-center">
        <WholeAsk data={data} ask={ask} notes={actions.notes}>
          <span className="truncate">
            <span className="font-semibold">{roundLabel(ask)}:</span> {askTitle(data, ask)}
          </span>
          {count !== "" && (
            <span className={cn("shrink-0 whitespace-pre text-muted-foreground", HIDDEN_WHEN_NARROWEST)}>
              {" "}
              · {count}
            </span>
          )}
        </WholeAsk>
      </h3>
      {status !== "" && (
        <span className="inline-flex shrink-0 items-center gap-1 text-variants-meta text-muted-foreground">
          <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:hidden" />
          {status}
        </span>
      )}
    </TitleRow>
  );
}

/** A section's heading, then what goes at its end. */
export function TitleRow({ end, children }: { readonly end: ReactNode; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-7 min-w-0 shrink-0 items-center gap-1.5">
      {children}
      <span className="-mr-1.5 ml-auto flex shrink-0 items-center">{end}</span>
    </div>
  );
}

/** How an ask came from where it started: "Explored from", "Refined", or "Another take on" for a redo. */
function originVerb({ mode, quickAsk }: ShownAsk): string {
  if (quickAsk === "redo") return "Another take on";
  return mode === "refine" ? "Refined" : "Explored from";
}

interface WholeAskProps {
  readonly data: TreeData;
  readonly ask: ShownAsk;
  /** What Ask again and Edit can't repeat exactly. */
  readonly notes: readonly string[];
  /** The title, which opens it. */
  readonly children: ReactNode;
}

/** The whole ask, opened from its title: its words, where it grew from and when, and its pictures and links. */
function WholeAsk({ data, ask, notes, children }: WholeAskProps) {
  const { references = [], startedAt } = ask;
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "-mx-1 flex min-h-6 min-w-0 cursor-pointer items-center rounded px-1 text-left hover:bg-accent",
          FOCUS_RING,
        )}
      >
        {children}
        <ChevronDown aria-hidden className="ml-1 size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        aria-label={`The whole ask of ${roundLabel(ask)}`}
        collisionPadding={12}
        className="flex max-h-(--radix-popover-content-available-height) w-96 max-w-[calc(100vw-1.5rem)] flex-col gap-2 overflow-y-auto p-3.5 text-variants-body"
      >
        <p className="whitespace-pre-line wrap-anywhere">{askText(ask)}</p>
        <p className="wrap-anywhere text-variants-meta text-muted-foreground">
          {originVerb(ask)} {fromName(data, ask)}
          {startedAt !== undefined && (
            <>
              {" · "}
              <time dateTime={new Date(startedAt).toISOString()}>{askedAt(startedAt)}</time>
            </>
          )}
        </p>
        {references.length > 0 && <SentReferences references={references} />}
        {notes.map((note) => (
          <p key={note} className="text-variants-meta text-muted-foreground">
            {note}
          </p>
        ))}
      </PopoverContent>
    </Popover>
  );
}
