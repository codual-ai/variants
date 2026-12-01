import { ChevronRight, LoaderCircle, Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import { roundLabel } from "../ask-rounds.js";
import { namesLine } from "../ask-summary.js";
import { cn } from "../ui/cn.js";
import { rowsAbove } from "./outline.js";
import { originWords, readyNames, roundStatus, roundTitle, roundWords, type TreeData } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";

/** A row's focus ring and selected look; the ring goes on the row itself, not around the rounds nested in it. */
const ITEM = "outline-none [&:focus-visible>div]:ring-2 [&:focus-visible>div]:ring-ring";
const ROW = "flex cursor-pointer items-start gap-1.5 rounded-lg px-2 py-1.5 hover:bg-accent";

/** Where a round's chevron goes; kept on rows without one, so the numbers line up. */
const CHEVRON_SLOT = "size-4.5 shrink-0";

interface RowProps {
  readonly data: TreeData;
  readonly view: OutlineView;
  /** The row Tab reaches the tree on. */
  readonly tabStop: string;
}

/** The tree's first row: your current screen, as it is in your branch now. */
export function CurrentRow({ data, view, tabStop }: RowProps) {
  const isSelected = view.selected === CURRENT_ROW;
  return (
    <div
      role="treeitem"
      aria-level={1}
      aria-posinset={1}
      aria-setsize={1 + view.groupUnder(null).rounds.length}
      aria-selected={isSelected}
      aria-label="Your current screen"
      tabIndex={tabStop === CURRENT_ROW ? 0 : -1}
      data-round={CURRENT_ROW}
      className={ITEM}
    >
      <div data-row-content className={cn(ROW, isSelected && "bg-muted")}>
        <RoundBadge look={badgeLook(view, CURRENT_ROW)} className="mt-0.5 px-0">
          <Smartphone aria-hidden className="inline size-3" />
        </RoundBadge>
        <span className="min-w-0">
          <span className="block font-medium">Your current screen</span>
          <span
            title={data.root.branch}
            className="block truncate font-mono text-variants-meta text-muted-foreground"
          >
            {data.root.branch}
          </span>
        </span>
      </div>
    </div>
  );
}

/** The rows nested under a round, or the top ones for `null`; a long group keeps its older rounds behind one row. */
export function RoundGroup({ under, ...props }: RowProps & { readonly under: string | null }) {
  const { rounds, older } = props.view.groupUnder(under);
  const [firstOlder] = older;
  // The top rows come after your current screen, which counts as one of them.
  const before = under === null ? 1 : 0;
  return rounds.map((round, index) => {
    const setPlace = { "aria-posinset": before + index + 1, "aria-setsize": before + rounds.length };
    if (!older.has(round)) return <RoundRow key={round} round={round} setPlace={setPlace} {...props} />;
    if (round !== firstOlder) return null;
    const level = props.data.outline.rounds.get(round)?.place.level ?? 1;
    return <OlderRow key={round} under={under} count={older.size} level={level} setPlace={setPlace} />;
  });
}

/** Where a row sits among the rows beside it, hidden older ones included, for screen readers. */
interface SetPlace {
  readonly "aria-posinset": number;
  readonly "aria-setsize": number;
}

interface OlderRowProps {
  readonly under: string | null;
  readonly count: number;
  readonly level: number;
  readonly setPlace: SetPlace;
}

/** "Show 5 older", in the place of a long group's older rounds. */
function OlderRow({ under, count, level, setPlace }: OlderRowProps) {
  return (
    <div
      role="treeitem"
      aria-level={level}
      aria-selected={false}
      {...setPlace}
      tabIndex={-1}
      data-older={under ?? CURRENT_ROW}
      className={ITEM}
    >
      <div data-row-content className={cn(ROW, "text-variants-meta text-muted-foreground")}>
        <span aria-hidden className={CHEVRON_SLOT} />
        Show {count} older
      </div>
    </div>
  );
}

interface RoundRowProps extends RowProps {
  readonly round: string;
  readonly setPlace: SetPlace;
}

/**
 * One round: a chevron when rows nest under it, its number, its title, and where it grew from (its variants' names
 * when that is your current screen).
 */
function RoundRow({ round, setPlace, ...props }: RoundRowProps) {
  const { data, view, tabStop } = props;
  const entry = data.outline.rounds.get(round);
  if (entry === undefined) return null;
  const { ask, place } = entry;
  const hasRows = view.groupUnder(round).rounds.length > 0;
  const isOpen = hasRows && view.isOpen(round);
  const isSelected = view.selected === round;
  const isOnPhone = data.phoneRound === round;
  const status = roundStatus(data, ask);
  const words = roundWords(data, ask);
  return (
    <div
      role="treeitem"
      aria-level={place.level}
      {...setPlace}
      aria-expanded={hasRows ? isOpen : undefined}
      aria-selected={isSelected}
      aria-label={`${words}${isOnPhone ? " · on phone" : ""}${ledWords(data, view, round)}`}
      title={words}
      tabIndex={tabStop === round ? 0 : -1}
      data-round={round}
      className={ITEM}
    >
      <div data-row-content className={cn(ROW, isSelected && "bg-muted")}>
        <span
          aria-hidden
          data-chevron
          className={cn(
            CHEVRON_SLOT,
            "mt-0.5 grid place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground",
          )}
        >
          {hasRows && <ChevronRight className={cn("size-3.5 transition-transform", isOpen && "rotate-90")} />}
        </span>
        <RoundBadge look={badgeLook(view, round)} className="mt-0.5">
          {place.number}
        </RoundBadge>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium">{roundTitle(data, ask)}</span>
            {isOnPhone && <OnPhoneTag />}
          </span>
          <span className="flex min-w-0 items-center gap-1 text-variants-meta text-muted-foreground">
            {status !== "" && (
              <LoaderCircle aria-hidden className="size-3 shrink-0 animate-spin motion-reduce:hidden" />
            )}
            <span className="truncate">
              {status || (originWords(data, ask) ?? namesLine(readyNames(data, ask)))}
            </span>
          </span>
        </span>
      </div>
      {isOpen && (
        // biome-ignore lint/a11y/useSemanticElements: a tree's nested rows are a group, not a form's fieldset
        <div role="group" className="ml-4.5 border-l border-border pl-2">
          <RoundGroup under={round} {...props} />
        </div>
      )}
    </div>
  );
}

/** " · led to Round 1.1.4" on a round the selected one grew from; nothing on any other. */
function ledWords(data: TreeData, view: OutlineView, round: string): string {
  const selected = data.outline.rounds.get(view.selected)?.ask;
  return selected !== undefined && view.ledToSelected(round) ? ` · led to ${roundLabel(selected)}` : "";
}

/** Whether a round's row is in the tree now: shown by Path only, with every row it is nested in open. */
export const isRowVisible = (data: TreeData, view: OutlineView, round: string) =>
  view.isShown(round) &&
  rowsAbove(data.outline, round).every((above) => view.isShown(above) && view.isOpen(above));

type BadgeLook = "plain" | "led" | "selected";

const BADGE_LOOKS: Readonly<Record<BadgeLook, string>> = {
  plain: "border-border text-muted-foreground",
  led: "border-foreground text-foreground",
  selected: "border-foreground bg-foreground text-background",
};

function badgeLook(view: OutlineView, round: string): BadgeLook {
  if (view.selected === round) return "selected";
  return view.ledToSelected(round) ? "led" : "plain";
}

/** A row's number or icon in a small box, filled in on the selected row and outlined on the rounds that led to it. */
export function RoundBadge({
  look,
  className,
  children,
}: {
  readonly look: BadgeLook;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "min-w-5.5 shrink-0 rounded-[5px] border px-1.5 text-center text-variants-caption tabular-nums",
        BADGE_LOOKS[look],
        className,
      )}
    >
      {children}
    </span>
  );
}

function OnPhoneTag() {
  return (
    <span className="shrink-0 rounded-full bg-variants-selection px-1.5 text-variants-caption font-medium whitespace-nowrap text-variants-selection-foreground">
      On phone
    </span>
  );
}
