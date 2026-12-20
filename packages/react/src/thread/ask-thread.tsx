import { LoaderCircle } from "lucide-react";
import { roundLabel } from "../ask-rounds.js";
import { AskEndLine } from "../asks/ask-end-line.js";
import { CurrentSection } from "../tree/current-section.js";
import { askTitle, roundStatus, type TreeData } from "../tree/tree-data.js";
import { cn } from "../ui/cn.js";
import { AnswerCards } from "./answer-cards.js";
import { AskBubble } from "./ask-bubble.js";
import { ReplyBubble } from "./reply-bubble.js";
import type { ThreadState, Turn } from "./use-thread.js";

interface AskThreadProps {
  readonly data: TreeData;
  readonly thread: ThreadState;
  /** Shows a round in the Tree. */
  readonly onShowRound: (round: string) => void;
}

/**
 * The asks that led to what's on the phone, oldest first, each over its answer, then your current screen while it's
 * on the phone, just above the ask box. It starts at its end, and stays there as it grows.
 */
export function AskThread({ data, thread, onShowRound }: AskThreadProps) {
  const isOnCurrent = data.previewing === data.root.id;
  return (
    <div
      data-variants-part="thread"
      className="variants-scroll flex min-h-0 flex-1 flex-col-reverse border-b border-border"
    >
      <div className={cn("flex flex-col gap-5 pt-4", !isOnCurrent && "pb-3")}>
        {thread.turns.length > 0 && (
          <ol aria-label="Asks that led here" className="flex flex-col gap-5 px-4">
            {thread.turns.map((turn) => (
              <TurnItem
                key={turn.ask.id}
                data={data}
                turn={turn}
                thread={thread}
                onShowRound={() => onShowRound(turn.ask.id)}
              />
            ))}
          </ol>
        )}
        {isOnCurrent && (
          <div className="border-t border-border first:border-t-0">
            <CurrentSection data={data} size="small" />
          </div>
        )}
      </div>
    </div>
  );
}

interface TurnItemProps {
  readonly data: TreeData;
  readonly turn: Turn;
  readonly thread: ThreadState;
  readonly onShowRound: () => void;
}

/**
 * One ask and its answer: its variants, how far it is while it runs, and how it ended when that needs saying; an
 * archived one a kept round grew from keeps only its words, so what follows still reads right.
 */
function TurnItem({ data, turn, thread, onShowRound }: TurnItemProps) {
  const { ask } = turn;
  if (ask.isArchived)
    return (
      <li className="ml-auto max-w-4/5 text-right text-variants-meta wrap-anywhere text-muted-foreground">
        <span className="sr-only">You asked: </span>
        {askTitle(data, ask)} · {roundLabel(ask)} · archived
      </li>
    );
  const status = roundStatus(data, ask);
  return (
    <li className="flex min-w-0 flex-col gap-2.5">
      <AskBubble
        ask={ask}
        title={askTitle(data, ask)}
        actions={data.roundActions(ask)}
        queue={ask.isQueued ? data.queueActions(ask) : null}
        onShowRound={onShowRound}
      />
      {data.showsNote && <ReplyBubble data={data} turn={turn} />}
      <AnswerCards
        data={data}
        turn={turn}
        isOpen={thread.isOpen(ask.id)}
        onOpenChange={(isOpen) => thread.setOpen(ask.id, isOpen)}
      />
      {status !== "" && (
        <p className="inline-flex items-center gap-1 text-variants-meta text-muted-foreground">
          <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:hidden" />
          {status}
        </p>
      )}
      <AskEndLine ask={ask} />
    </li>
  );
}
