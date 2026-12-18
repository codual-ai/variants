import { Pencil, RotateCw } from "lucide-react";
import { Button } from "../ui/button.js";
import { HIDDEN_WHEN_NARROW } from "../ui/narrow.js";
import { Tooltip } from "../ui/tooltip.js";

export const ASK_AGAIN_TIP = "Sends the same ask again as a new round. This one stays.";

/** A round's Ask again and Edit. */
export interface RoundActions {
  /** Why Ask again and Edit are off: an action is on its way, or the queue is full; `null` when they're on. */
  readonly off: string | null;
  /** What Ask again and Edit can't repeat exactly: a count Explore no longer makes. */
  readonly notes: readonly string[];
  readonly onAskAgain: () => void;
  /** `null` for a redo, which has no words of its own to edit. */
  readonly onEdit: (() => void) | null;
}

/** Ask again and Edit, beside a round's title; off, they say why on hover or focus. */
export function RoundActionButtons({ off, notes, onAskAgain, onEdit }: RoundActions) {
  return (
    <>
      <Tooltip content={off ?? [ASK_AGAIN_TIP, ...notes].join(" ")}>
        <Button variant="outline" size="xs" {...unless(off, onAskAgain)} className="font-normal">
          <RotateCw aria-hidden />
          <span className={HIDDEN_WHEN_NARROW}>Ask again</span>
        </Button>
      </Tooltip>
      {onEdit !== null && <EditButton off={off} onEdit={onEdit} />}
    </>
  );
}

function EditButton({ off, onEdit }: { readonly off: string | null; readonly onEdit: () => void }) {
  return (
    <Tooltip content={off ?? "Edit"}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Edit"
        {...unless(off, onEdit)}
        className="size-7 [&_svg]:size-3.5"
      >
        <Pencil aria-hidden />
      </Button>
    </Tooltip>
  );
}

/** The same element whether on or off, so focus stays on it. */
export const unless = (off: string | null, onClick: () => void) => ({
  "aria-disabled": off !== null || undefined,
  onClick: () => {
    if (off === null) onClick();
  },
});
