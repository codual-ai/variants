import { roundLabel } from "../ask-rounds.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { unless } from "./round-actions.js";

/** What a queued ask says, and its Start, Edit and Remove. */
export interface QueueActions {
  /** "In the queue", and what it waits for. */
  readonly words: string;
  /** Whether Codual is taking the last action, so they're all off for a moment, saying nothing. */
  readonly isWaiting: boolean;
  /** Why Edit alone is off; `null` when it's on. */
  readonly editOff: string | null;
  /** `null` unless the queue waits for Start, with this ask first. */
  readonly onStart: (() => void) | null;
  /** `null` for a redo, which has no words of its own to edit. */
  readonly onEdit: (() => void) | null;
  readonly onRemove: () => void;
}

interface QueueButtonsProps {
  readonly ask: ShownAsk;
  readonly actions: QueueActions;
  /** -1 on a tree row, whose buttons are for the pointer; keyboards and screen readers use the selected round's. */
  readonly tabIndex?: -1;
}

/** Start, while the queue waits for it, Edit and Remove; Edit, when it's off, says why on hover or focus. */
export function QueueButtons({ ask, actions, tabIndex }: QueueButtonsProps) {
  const { isWaiting, editOff, onStart, onEdit, onRemove } = actions;
  const action = (label: string, why: string | null, onClick: () => void) => (
    <Tooltip content={why}>
      <Button
        variant={label === "Start" ? "outline" : "ghost"}
        size="xs"
        aria-label={`${label} ${roundLabel(ask)}`}
        {...unless(isWaiting || why !== null, onClick)}
        tabIndex={tabIndex}
        className="px-1.5 font-normal"
      >
        {label}
      </Button>
    </Tooltip>
  );
  return (
    <span aria-hidden={tabIndex === -1 || undefined} className="flex shrink-0 items-center">
      {onStart !== null && action("Start", null, onStart)}
      {onEdit !== null && action("Edit", editOff, onEdit)}
      {action("Remove", null, onRemove)}
    </span>
  );
}
