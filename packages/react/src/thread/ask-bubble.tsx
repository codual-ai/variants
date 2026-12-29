import { roundLabel } from "../ask-rounds.js";
import { type QueueActions, QueueButtons } from "../asks/queue-buttons.js";
import { ASK_AGAIN_TIP, type RoundActions, unless } from "../asks/round-actions.js";
import { SentReferences } from "../asks/sent-references.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";

interface AskBubbleProps {
  readonly ask: ShownAsk;
  /** What was asked: a Refine's starts with what it refined. */
  readonly title: string;
  readonly actions: RoundActions;
  /** A queued ask's words and buttons, in place of Ask again and Edit; `null` for any other. */
  readonly queue: QueueActions | null;
  /** Shows its round in the Tree. */
  readonly onShowRound: () => void;
}

const WORD = "h-6 px-1.5 font-normal text-muted-foreground";

/**
 * What was asked, on the right, with its pictures and links, over its round's number, Ask again and Edit, or what it
 * waits for in the queue and its buttons.
 */
export function AskBubble({ ask, title, actions, queue, onShowRound }: AskBubbleProps) {
  const { references = [] } = ask;
  const { off, isWaiting, notes, onAskAgain, onEdit } = actions;
  const isOff = isWaiting || off !== null;
  return (
    <div className="flex flex-col items-end gap-1">
      <div
        data-variants-part="ask-bubble"
        className="flex max-w-4/5 min-w-0 flex-col gap-2 rounded-2xl rounded-br-sm border border-border px-3.5 py-2"
      >
        <p className="whitespace-pre-line wrap-anywhere">
          <span className="sr-only">You asked: </span>
          {title}
        </p>
        {references.length > 0 && <SentReferences references={references} />}
      </div>
      <div className="-mr-1.5 flex items-center text-variants-meta">
        <Tooltip content="Show in Tree">
          <Button
            variant="ghost"
            size="xs"
            aria-label={`${roundLabel(ask)}, show in Tree`}
            onClick={onShowRound}
            className={WORD}
          >
            <span
              className={cn(
                "rounded-[5px] border border-border px-1.5 tabular-nums",
                ask.isQueued && "border-dashed",
              )}
            >
              {roundLabel(ask)}
            </span>
          </Button>
        </Tooltip>
        {queue !== null ? (
          <>
            <span className="px-1.5 text-muted-foreground">{queue.words}</span>
            <QueueButtons ask={ask} actions={queue} />
          </>
        ) : (
          <>
            <Tooltip content={off ?? [ASK_AGAIN_TIP, ...notes].join(" ")}>
              <Button variant="ghost" size="xs" {...unless(isOff, onAskAgain)} className={WORD}>
                Ask again
              </Button>
            </Tooltip>
            {onEdit !== null && (
              <Tooltip content={off}>
                <Button variant="ghost" size="xs" {...unless(isOff, onEdit)} className={WORD}>
                  Edit
                </Button>
              </Tooltip>
            )}
          </>
        )}
      </div>
    </div>
  );
}
