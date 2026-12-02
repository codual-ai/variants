import { type KeyboardEvent, type MouseEvent, useEffect, useRef, useState } from "react";
import { revealIn } from "../ui/reveal.js";
import { ArchivedButton } from "./archive-views.js";
import { CurrentRow, RoundGroup } from "./round-row.js";
import { NoStarred } from "./starred.js";
import type { TreeData } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";

const ROW_SELECTOR = '[role="treeitem"]';

/** The row a click or key is on; none on a queued ask's buttons, which act on their own. */
const rowAt = (target: EventTarget) =>
  target instanceof Element && target.closest("button") === null
    ? target.closest<HTMLElement>(ROW_SELECTOR)
    : null;

const rowOf = (tree: HTMLElement, round: string) =>
  tree.querySelector<HTMLElement>(`[data-round="${CSS.escape(round)}"]`);

/**
 * The rounds as an outline under your current screen, each nested under the round it grew from. Arrow keys move
 * between rows, → and ← open and close them, Enter selects one for the section below, or checks it while choosing what
 * to archive.
 */
export function TreeOutline({ data, view }: { readonly data: TreeData; readonly view: OutlineView }) {
  const { starred } = view;
  const scroller = useRef<HTMLDivElement>(null);
  const [hasFocus, setHasFocus] = useState(false);
  const entry = view.isSelectedVisible ? view.selected : view.firstRow;
  // Tab reaches the tree on the selected row; once inside, no row is a stop, so Tab leaves from whichever has focus.
  const tabStop = hasFocus ? null : entry;
  // Scrolls only the tree to the row asked for.
  useEffect(() => {
    const element = scroller.current;
    const row = element && rowOf(element, view.reveal.round);
    if (!element || !row) return;
    if (view.reveal.takesFocus) row.focus({ preventScroll: true });
    revealIn(element, row.firstElementChild instanceof HTMLElement ? row.firstElementChild : row);
  }, [view.reveal]);

  // A new round can hide the row with focus behind "Show older": focus goes to the selected row instead.
  useEffect(() => {
    const element = scroller.current;
    if (hasFocus && element?.contains(document.activeElement) === false) rowOf(element, entry)?.focus();
  });

  const activate = ({ dataset: { round, older } }: HTMLElement) => {
    const { archive } = data;
    archive?.clearFailure();
    if (round !== undefined && archive?.mode === "choosing") {
      if (round !== CURRENT_ROW && !view.isContext(round) && archive.whyNot(round) === undefined)
        archive.press(round);
    } else if (round !== undefined && !view.isContext(round)) view.select(round);
    else if (older !== undefined) view.showOlder(older === CURRENT_ROW ? null : older);
  };

  const click = (event: MouseEvent) => {
    const row = rowAt(event.target);
    if (row === null || !(event.target instanceof Element)) return;
    const { round } = row.dataset;
    const expanded = row.getAttribute("aria-expanded");
    const isOnChevron = event.target.closest("[data-chevron]") !== null;
    if (isOnChevron && round !== undefined && expanded !== null) {
      view.setOpen(round, expanded === "false");
    } else {
      activate(row);
    }
  };

  const browse = (event: KeyboardEvent<HTMLElement>) => {
    const row = rowAt(event.target);
    if (row === null || event.altKey || event.ctrlKey || event.metaKey) return;
    const { round } = row.dataset;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(ROW_SELECTOR)];
    const at = rows.indexOf(row);
    const expanded = row.getAttribute("aria-expanded");
    switch (event.key) {
      case "ArrowDown":
        rows[at + 1]?.focus();
        break;
      case "ArrowUp":
        rows[at - 1]?.focus();
        break;
      case "Home":
        rows[0]?.focus();
        break;
      case "End":
        rows.at(-1)?.focus();
        break;
      case "ArrowRight":
        if (expanded === "true") rows[at + 1]?.focus();
        else if (expanded === "false" && round !== undefined) view.setOpen(round, true);
        break;
      case "ArrowLeft":
        if (expanded === "true" && round !== undefined) view.setOpen(round, false);
        else row.parentElement?.closest<HTMLElement>(ROW_SELECTOR)?.focus();
        break;
      case "Enter":
      case " ":
        activate(row);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    // Not a Tab stop of its own, which a browser makes a scroller while none of its rows is one.
    <div
      ref={scroller}
      tabIndex={-1}
      className="size-full overflow-auto px-2 pt-2 pb-2.5 text-variants-body outline-none"
    >
      {starred?.isOnly === true && starred.rounds.size === 0 && <NoStarred view={starred} />}
      <div
        role="tree"
        aria-label="Rounds"
        onFocus={() => setHasFocus(true)}
        onBlur={() => setHasFocus(false)}
        onKeyDown={browse}
        onClick={click}
      >
        {starred?.isOnly !== true && <CurrentRow data={data} view={view} tabStop={tabStop} />}
        <RoundGroup under={null} data={data} view={view} tabStop={tabStop} />
      </div>
      {data.archive !== null && starred?.isOnly !== true && <ArchivedButton archive={data.archive} />}
    </div>
  );
}
