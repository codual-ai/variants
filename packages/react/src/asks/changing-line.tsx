import type { Keep, Selection } from "@codual/variants-core/browser";
import { MousePointer2, Pin, X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { fixedLabels } from "../fixed.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import type { SelectedArea } from "./area-ask.js";
import { AreaThumbnail } from "./area-thumbnail.js";

const CHANGE_FIXED = "Change what’s fixed";
const SELECT_A_SECTION = "Select a section";
const CHANGES = "Changes";
const STAYS = "Stays the same";

export interface ChangingLineProps {
  /** Why asking isn't possible right now, shown instead of what an ask changes; `null` when it is. */
  readonly unavailable: string | null;
  readonly selection: Selection;
  /** The selection in words, such as "Whole screen" or "Plans". */
  readonly scope: string;
  /** What a whole ask covers here, such as "Whole screen", for going back from a section. */
  readonly wholeScope: string;
  readonly fixed: Keep;
  readonly isSelecting: boolean;
  /** The selected part, when it's placed on the preview, shown as a small picture of it. */
  readonly area: SelectedArea | undefined;
  readonly onClearPart: () => void;
  readonly onOpenFixed: () => void;
}

/** The lines under the ask box: "Changes: Whole screen", then "Stays the same: Colors & type, Text", each whole. */
export function ChangingLine(props: ChangingLineProps) {
  const summaryId = useId();
  const changes = props.isSelecting ? SELECT_A_SECTION : props.scope;
  const staying = fixedLabels(props.fixed).join(", ");
  const summary = props.unavailable ?? summaryOf(changes, staying);
  return (
    <div className="flex items-center gap-1 border-t border-border py-1 pr-1 pl-3 text-variants-meta text-muted-foreground">
      <p id={summaryId} className="flex min-w-0 flex-1 flex-col">
        {props.unavailable ?? (
          <>
            <SummaryItem label={CHANGES}>
              <ChangesValue {...props} changes={changes} />
            </SummaryItem>
            {staying !== "" && (
              <SummaryItem label={STAYS}>
                <span className="min-w-0 font-medium text-foreground">{staying}</span>
              </SummaryItem>
            )}
          </>
        )}
      </p>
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

/** One line of the summary, its label then its value, wrapping rather than cutting the value short. */
function SummaryItem({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1">
      <span className="shrink-0">{label}:</span> {children}
    </span>
  );
}

type ChangesValueProps = Pick<
  ChangingLineProps,
  "selection" | "wholeScope" | "isSelecting" | "onClearPart" | "area"
> & { readonly changes: string };

function ChangesValue({ selection, wholeScope, isSelecting, onClearPart, area, changes }: ChangesValueProps) {
  if (isSelecting) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1 font-medium text-variants-selection">
        <MousePointer2 aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{changes}</span>
      </span>
    );
  }
  return (
    <>
      {area !== undefined && <AreaThumbnail src={area.src} rect={area.rect} />}
      <span className={cn("truncate font-medium text-foreground", area?.region.label === null && "sr-only")}>
        {changes}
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
    </>
  );
}
