import type { Keep, Selection } from "@codual/variants-core/browser";
import { MousePointer2, Pin, X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { fixedLabels } from "../fixed.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";

const CHANGE_FIXED = "Change what’s fixed";
const SELECT_A_SECTION = "Select a section";
const CHANGES = "Changes";
const STAYS = "Stays the same";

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

/** The line under the ask box: "Changes: Whole screen · Stays the same: Colors & type, Text". */
export function ChangingLine(props: ChangingLineProps) {
  const summaryId = useId();
  const changes = props.isSelecting ? SELECT_A_SECTION : props.scope;
  const staying = fixedLabels(props.fixed).join(", ");
  const summary = props.unavailable ?? summaryOf(changes, staying);
  return (
    <div className="flex items-center gap-1 border-t border-border py-0.5 pr-1 pl-3 text-xs leading-normal text-muted-foreground">
      <Tooltip content={summary}>
        <p id={summaryId} className="flex min-w-0 flex-1 items-center gap-3 whitespace-nowrap">
          {props.unavailable ?? (
            <>
              <SummaryItem label={CHANGES} className="max-w-1/2 shrink-0">
                <ChangesValue {...props} changes={changes} />
              </SummaryItem>
              {staying !== "" && (
                <SummaryItem label={STAYS}>
                  <span className="truncate font-medium text-foreground">{staying}</span>
                </SummaryItem>
              )}
            </>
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

function summaryOf(changes: string, staying: string): string {
  const items = [`${CHANGES}: ${changes}`];
  if (staying !== "") items.push(`${STAYS}: ${staying}`);
  return items.join(" · ");
}

function SummaryItem({
  label,
  className,
  children,
}: {
  readonly label: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      <span className="shrink-0">{label}:</span> {children}
    </span>
  );
}

type ChangesValueProps = Pick<
  ChangingLineProps,
  "selection" | "wholeScope" | "isSelecting" | "onClearPart"
> & { readonly changes: string };

function ChangesValue({ selection, wholeScope, isSelecting, onClearPart, changes }: ChangesValueProps) {
  if (isSelecting) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-variants-selection">
        <MousePointer2 aria-hidden className="size-3.5" />
        {changes}
      </span>
    );
  }
  return (
    <>
      <span className="truncate font-medium text-foreground">{changes}</span>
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
    </>
  );
}
