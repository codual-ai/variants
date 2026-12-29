import { Pencil, RotateCw } from "lucide-react";
import { Button } from "../ui/button.js";
import { HIDDEN_WHEN_NARROW } from "../ui/narrow.js";
import { Tooltip } from "../ui/tooltip.js";

export const ASK_AGAIN_TIP = "Sends the same ask again as a new round. This one stays.";

/** A round's Ask again and Edit. */
export interface RoundActions {
  /** Why Ask again and Edit are off: the queue is full; `null` when they're on. */
  readonly off: string | null;
  /** Whether Codual is taking the last action, so they're off for a moment, saying nothing. */
  readonly isBusy: boolean;
  /** What Ask again and Edit can't repeat exactly: a count Explore no longer makes. */
  readonly notes: readonly string[];
  readonly onAskAgain: () => void;
  /** `null` for a redo, which has no words of its own to edit. */
  readonly onEdit: (() => void) | null;
}

/** Ask again and Edit, beside a round's title; off, they say why on hover or focus. */
export function RoundActionButtons({ off, isBusy, notes, onAskAgain, onEdit }: RoundActions) {
  const isOff = isBusy || off !== null;
  return (
    <>
      <Tooltip content={off ?? [ASK_AGAIN_TIP, ...notes].join(" ")}>
        <Button variant="outline" size="xs" {...unless(isOff, onAskAgain)} className="font-normal">
          <RotateCw aria-hidden />
          <span className={HIDDEN_WHEN_NARROW}>Ask again</span>
        </Button>
      </Tooltip>
      {onEdit !== null && <EditButton off={off} isOff={isOff} onEdit={onEdit} />}
    </>
  );
}

interface EditButtonProps {
  readonly off: string | null;
  readonly isOff: boolean;
  readonly onEdit: () => void;
}

function EditButton({ off, isOff, onEdit }: EditButtonProps) {
  return (
    <Tooltip content={off ?? "Edit"}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Edit"
        {...unless(isOff, onEdit)}
        className="size-7 [&_svg]:size-3.5"
      >
        <Pencil aria-hidden />
      </Button>
    </Tooltip>
  );
}

/** The same element whether on or off, so focus stays on it. */
export const unless = (isOff: boolean, onClick: () => void) => ({
  "aria-disabled": isOff || undefined,
  onClick: () => {
    if (!isOff) onClick();
  },
});
