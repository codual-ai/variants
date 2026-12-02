import { RotateCw, X } from "lucide-react";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { unless } from "./round-actions.js";

export interface EmptyAskLineProps {
  /** Why the ask made nothing, and what of it couldn't be put back in the box. */
  readonly why: string;
  /** What Ask again does. */
  readonly tip: string;
  /** Why Ask again is off; `null` when it's on. */
  readonly off: string | null;
  readonly onAskAgain: () => void;
  readonly onDismiss: () => void;
}

/** Above the ask box: why the last ask made nothing, with Ask again and ×. */
export function EmptyAskLine({ why, tip, off, onAskAgain, onDismiss }: EmptyAskLineProps) {
  return (
    <section
      aria-label="Last ask"
      className="mb-2 flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-background py-1 pr-1 pl-3 text-variants-meta shadow-variants-sm"
    >
      <p className="min-w-0 flex-1 text-muted-foreground">{why}</p>
      <Tooltip content={off ?? tip}>
        <Button variant="outline" size="xs" {...unless(off, onAskAgain)} className="font-normal">
          <RotateCw aria-hidden />
          Ask again
        </Button>
      </Tooltip>
      <Tooltip content="Dismiss">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="size-7 [&_svg]:size-3.5"
        >
          <X aria-hidden />
        </Button>
      </Tooltip>
    </section>
  );
}
