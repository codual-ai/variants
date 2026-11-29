import type { Keep, Selection } from "@codual/variants-core/browser";
import { MousePointer2, Pin, X } from "lucide-react";
import { useId } from "react";
import { changingTarget, keepingOf } from "../ask-summary.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";

const CHANGE_FIXED = "Change what’s fixed";

interface ChangingLineProps {
  /** Why asking isn't possible right now, shown instead of what an ask changes; `null` when it is. */
  readonly unavailable: string | null;
  readonly selection: Selection;
  /** The selection in words, such as "Whole screen" or "Plans". */
  readonly scope: string;
  /** What a whole ask covers here, such as "Whole screen", for going back from a section. */
  readonly wholeScope: string;
  readonly fixed: Keep;
  readonly isSelecting: boolean;
  readonly onClearPart: () => void;
  readonly onOpenFixed: () => void;
}

/** The line under the ask box, in plain words: "Changing the whole screen · Keeping layout, text". */
export function ChangingLine(props: ChangingLineProps) {
  const keeping = keepingOf(props.fixed);
  const summaryId = useId();
  const summary = summaryOf(props, keeping);
  return (
    <div className="flex items-center gap-1 border-t border-border py-0.5 pr-1 pl-3 text-xs leading-normal text-muted-foreground">
      <Tooltip content={summary}>
        <p id={summaryId} className="flex min-w-0 flex-1 items-center gap-1 whitespace-nowrap">
          {props.unavailable ?? <Changing {...props} />}
          {props.unavailable === null && keeping !== null && (
            <span className="min-w-0 truncate">
              · Keeping <span className="text-foreground">{keeping}</span>
            </span>
          )}
        </p>
      </Tooltip>
      <Tooltip content={`${summary}. ${CHANGE_FIXED}.`}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={CHANGE_FIXED}
          aria-describedby={summaryId}
          onClick={props.onOpenFixed}
        >
          <Pin aria-hidden />
        </Button>
      </Tooltip>
    </div>
  );
}

/** The whole line as one sentence, for the tooltips that show it uncut. */
function summaryOf(props: ChangingLineProps, keeping: string | null): string {
  if (props.unavailable !== null) return props.unavailable;
  const changing = props.isSelecting
    ? "Select a section"
    : `Changing ${changingTarget(props.selection, props.scope)}`;
  return keeping === null ? changing : `${changing} · Keeping ${keeping}`;
}

type ChangingProps = Pick<
  ChangingLineProps,
  "selection" | "scope" | "wholeScope" | "isSelecting" | "onClearPart"
>;

function Changing({ selection, scope, wholeScope, isSelecting, onClearPart }: ChangingProps) {
  if (isSelecting) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-variants-selection">
        <MousePointer2 aria-hidden className="size-3.5" />
        Select a section
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-1/2 shrink-0 items-center gap-1">
      <span className="truncate">
        Changing <span className="font-medium text-foreground">{changingTarget(selection, scope)}</span>
      </span>
      {selection.kind === "part" && (
        <button
          type="button"
          aria-label={`Back to the ${wholeScope.toLowerCase()}`}
          onClick={onClearPart}
          className={cn("shrink-0 cursor-pointer rounded hover:text-foreground", FOCUS_RING)}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      )}
    </span>
  );
}
