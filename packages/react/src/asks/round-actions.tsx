import { Pencil, RotateCw } from "lucide-react";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";

/** A round's Retry and Edit. */
export interface RoundActions {
  /** Why Retry and Edit are off: an ask is running; `null` when they're on. */
  readonly off: string | null;
  /** What Retry and Edit can't repeat exactly: images that weren't saved, or a count Explore no longer makes. */
  readonly notes: readonly string[];
  readonly onRetry: () => void;
  readonly onEdit: () => void;
}

/** Retry and Edit, beside a round's title; off, they say why on hover or focus. */
export function RoundActionButtons({ off, notes, onRetry, onEdit }: RoundActions) {
  return (
    <>
      <Tooltip content={off ?? (notes.join(" ") || null)}>
        <Button variant="outline" size="xs" {...unless(off, onRetry)} className="font-normal">
          <RotateCw aria-hidden />
          Retry
        </Button>
      </Tooltip>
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
    </>
  );
}

/** The same element whether on or off, so focus stays on it. */
const unless = (off: string | null, onClick: () => void) => ({
  "aria-disabled": off !== null || undefined,
  onClick: () => {
    if (off === null) onClick();
  },
});
