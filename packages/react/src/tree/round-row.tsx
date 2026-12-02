import { ChevronRight, LoaderCircle, Smartphone } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { roundLabel } from "../ask-rounds.js";
import { QueueButtons } from "../asks/queue-buttons.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { CheckBox } from "./archive-views.js";
import { RoundBadge } from "./round-badge.js";
import { roundStatus, roundTitle, roundWords, rowWords, type TreeData } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";

/** Said on a queued ask's row, whose buttons are for the pointer. */
const QUEUED_HINT = " · select it for Edit and Remove";

/** Where a round's chevron goes; kept on rows without one, so the numbers line up. */
const CHEVRON_SLOT = "size-4.5 shrink-0";

interface RowProps {
  readonly data: TreeData;
  readonly view: OutlineView;
  /** The row Tab reaches the tree on; `null` while focus is inside. */
  readonly tabStop: string | null;
}

interface TreeItemProps extends ComponentProps<"div"> {
  /** The row itself, which takes the hover, the focus ring and the selected look. */
  readonly row: ReactNode;
  /** The rows nested in it. */
  readonly children?: ReactNode;
}

function TreeItem({ row, title, className, children, ...item }: TreeItemProps) {
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: each row passes its own tabIndex
    <div
      role="treeitem"
      className="outline-none [&:focus-visible>div:first-child]:ring-2 [&:focus-visible>div:first-child]:ring-ring"
      {...item}
    >
      <div
        data-row-content
        title={title}
        className={cn(
          "flex cursor-pointer items-start gap-1.5 rounded-lg px-2 py-1.5 hover:bg-accent",
          item["aria-selected"] && "bg-muted",
          className,
        )}
      >
        {row}
      </div>
      {children}
    </div>
  );
}

const CANT_ARCHIVE_CURRENT = "Can’t be archived";

/** The tree's first row: your current screen, as it is in your branch now. */
export function CurrentRow({ data, view, tabStop }: RowProps) {
  const isChoosing = data.archive?.mode === "choosing";
  return (
    <TreeItem
      aria-level={1}
      aria-disabled={isChoosing || undefined}
      aria-posinset={1}
      aria-setsize={1 + view.groupUnder(null).rounds.length}
      aria-selected={view.selected === CURRENT_ROW}
      aria-label={isChoosing ? `Your current screen · ${CANT_ARCHIVE_CURRENT}` : "Your current screen"}
      tabIndex={tabStop === CURRENT_ROW ? 0 : -1}
      data-round={CURRENT_ROW}
      row={
        <>
          <RoundBadge view={view} round={CURRENT_ROW} className="px-0">
            <Smartphone aria-hidden className="inline size-3" />
          </RoundBadge>
          <span className="min-w-0">
            <span className="block font-medium">Your current screen</span>
            <span
              title={data.root.branch}
              className="block truncate font-mono text-variants-meta text-muted-foreground"
            >
              {isChoosing ? CANT_ARCHIVE_CURRENT : data.root.branch}
            </span>
          </span>
        </>
      }
    />
  );
}

/**
 * The rows nested under a round, or the top ones for `null`. A long group keeps its older rounds behind one "Show 5
 * older" row, where the first of them goes.
 */
export function RoundGroup({ under, ...props }: RowProps & { readonly under: string | null }) {
  const { rounds, older } = props.view.groupUnder(under);
  const [firstOlder] = older;
  // The top rows come after your current screen, which counts as one of them while it shows.
  const before = under === null && props.view.starred?.isOnly !== true ? 1 : 0;
  return rounds.map((round, index) => {
    const setPlace = { "aria-posinset": before + index + 1, "aria-setsize": before + rounds.length };
    if (!older.has(round)) return <RoundRow key={round} round={round} setPlace={setPlace} {...props} />;
    if (round !== firstOlder) return null;
    return (
      <TreeItem
        key="older"
        aria-level={props.data.outline.rounds.get(round)?.place.level}
        aria-selected={false}
        {...setPlace}
        tabIndex={-1}
        data-older={under ?? CURRENT_ROW}
        className="text-variants-meta text-muted-foreground"
        row={
          <>
            <span aria-hidden className={CHEVRON_SLOT} />
            Show {older.size} older
          </>
        }
      />
    );
  });
}

interface RoundRowProps extends RowProps {
  readonly round: string;
  /** Where it sits among the rows beside it, hidden older ones included, for screen readers. */
  readonly setPlace: Pick<ComponentProps<"div">, "aria-posinset" | "aria-setsize">;
}

/**
 * One round: a chevron when rows nest under it, its number, its title, and when it was asked; dimmed while it shows
 * only because a starred round is nested in it, and a thin gray line once archived, while a kept round is nested in it.
 * While choosing what to archive, a box says whether it's chosen.
 */
function RoundRow({ round, setPlace, ...props }: RoundRowProps) {
  const { data, view, tabStop } = props;
  const ask = data.outline.rounds.get(round);
  if (ask === undefined) return null;
  const { place } = ask;
  const hasRows = view.groupUnder(round).rounds.length > 0;
  const isOpen = hasRows && view.isOpen(round);
  const isOnPhone = data.phoneRound === round;
  const isContext = view.isContext(round);
  const status = roundStatus(data, ask);
  const words = roundWords(data, ask);
  const choosing = data.archive?.mode === "choosing" && !ask.isArchived ? data.archive : null;
  const isOff = isContext || choosing?.whyNot(round) !== undefined;
  const check = choosing?.checkOf(round);
  return (
    <TreeItem
      aria-level={place.level}
      {...setPlace}
      aria-expanded={hasRows ? isOpen : undefined}
      aria-selected={view.selected === round}
      aria-disabled={isOff || undefined}
      aria-checked={check}
      className={cn(
        isOff && "cursor-default hover:bg-transparent",
        isContext && !ask.isArchived && "opacity-55",
        ask.isArchived && "group/archived py-0 text-muted-foreground",
      )}
      aria-label={`${words}${isOnPhone ? " · on phone" : ""}${ledWords(data, view, round)}${ask.isQueued ? QUEUED_HINT : ""}`}
      title={words}
      tabIndex={tabStop === round ? 0 : -1}
      data-round={round}
      row={
        <>
          <span
            aria-hidden
            data-chevron
            className={cn(
              CHEVRON_SLOT,
              "relative mt-0.5 grid place-items-center rounded-sm text-muted-foreground after:absolute after:-inset-1",
              hasRows && "hover:bg-border hover:text-foreground",
            )}
          >
            {hasRows && (
              <ChevronRight
                className={cn(
                  "size-3.5 transition-transform motion-reduce:transition-none",
                  isOpen && "rotate-90",
                )}
              />
            )}
          </span>
          {check !== undefined && (
            <span className={cn("mt-0.5", isOff && "opacity-45")}>
              <CheckBox check={check} />
            </span>
          )}
          <RoundBadge view={view} round={round} className={cn(ask.isQueued && "border-dashed")}>
            {place.number}
          </RoundBadge>
          {ask.isArchived ? (
            <ArchivedWords data={data} ask={ask} />
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{roundTitle(data, ask)}</span>
              <span className="flex min-w-0 items-center gap-1 text-variants-meta text-muted-foreground">
                {status !== "" && (
                  <LoaderCircle aria-hidden className="size-3 shrink-0 animate-spin motion-reduce:hidden" />
                )}
                <span className="truncate">{rowWords(data, ask)}</span>
              </span>
            </span>
          )}
          {ask.isQueued && <QueueButtons ask={ask} actions={data.queueActions(ask)} tabIndex={-1} />}
        </>
      }
    >
      {isOpen && (
        // biome-ignore lint/a11y/useSemanticElements: a tree's nested rows are a group, not a form's fieldset
        <div role="group" className="ml-4.5 border-l border-border pl-2">
          <RoundGroup under={round} {...props} />
        </div>
      )}
    </TreeItem>
  );
}

/** " · led to Round 1.1.4" on a round the selected one grew from; nothing on any other. */
function ledWords(data: TreeData, view: OutlineView, round: string): string {
  const selected = data.outline.rounds.get(view.selected);
  return selected !== undefined && view.ledToSelected(round) ? ` · led to ${roundLabel(selected)}` : "";
}

/** An archived round's title on one line, with Restore on hover, focus or touch. */
function ArchivedWords({ data, ask }: { readonly data: TreeData; readonly ask: ShownAsk }) {
  const { archive } = data;
  return (
    <>
      <span className="min-w-0 truncate text-variants-meta">{roundTitle(data, ask)}</span>
      <span className="flex-1 text-variants-meta whitespace-nowrap">· archived</span>
      {archive?.mode === "list" && (
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Restore ${roundLabel(ask)}`}
          disabled={archive.isSaving}
          onClick={() => archive.restore(ask.id)}
          className="h-6 px-1.5 font-normal opacity-0 group-hover/archived:opacity-100 focus-visible:opacity-100 [:focus-visible>div>&]:opacity-100 [@media(hover:none)]:opacity-100"
        >
          Restore
        </Button>
      )}
    </>
  );
}
