import { type KeyboardEvent, type MouseEvent, useEffect, useRef } from "react";
import { revealIn } from "../ui/reveal.js";
import { CurrentRow, isRowVisible, RoundGroup } from "./round-row.js";
import type { TreeData } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";

const ROW_SELECTOR = '[role="treeitem"]';

/**
 * The rounds as an outline under your current screen, each nested under the round it grew from. Arrow keys move
 * between rows, → and ← open and close them, Enter selects one for the section below.
 */
export function TreeOutline({ data, view }: { readonly data: TreeData; readonly view: OutlineView }) {
  const scroller = useRef<HTMLDivElement>(null);
  const tabStop =
    view.selected !== CURRENT_ROW && isRowVisible(data, view, view.selected) ? view.selected : CURRENT_ROW;
  // Scrolls only the tree to the row asked for: the selected one, or the first round grown from a card.
  useEffect(() => {
    const element = scroller.current;
    const row = element?.querySelector<HTMLElement>(`[data-round="${CSS.escape(view.reveal.round)}"]`);
    if (element === null || row === null || row === undefined) return;
    if (view.reveal.takesFocus) row.focus({ preventScroll: true });
    revealIn(element, row.firstElementChild instanceof HTMLElement ? row.firstElementChild : row);
  }, [view.reveal]);

  const activate = (row: HTMLElement) => {
    const { round, older } = row.dataset;
    if (round !== undefined) view.select(round);
    else if (older !== undefined) view.showOlder(older === CURRENT_ROW ? null : older);
  };

  // A click on a row's chevron opens or closes it; anywhere else on the row, not the rounds nested in it, activates it.
  const click = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const row = event.target.closest<HTMLElement>(ROW_SELECTOR);
    const isOnRow = event.target === row || event.target.closest("[data-row-content]")?.parentElement === row;
    if (row === null || !isOnRow) return;
    const expanded = row.getAttribute("aria-expanded");
    const { round } = row.dataset;
    if (round !== undefined && event.target.closest("[data-chevron]") !== null && expanded !== null) {
      view.setOpen(round, expanded === "false");
    } else {
      activate(row);
    }
  };

  const browse = (event: KeyboardEvent<HTMLDivElement>) => {
    const row = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(ROW_SELECTOR) : null;
    if (row === null) return;
    const { round } = row.dataset;
    const expanded = row.getAttribute("aria-expanded");
    const opens = event.key === "ArrowRight" && expanded === "false";
    const closes = event.key === "ArrowLeft" && expanded === "true";
    if (round !== undefined && (opens || closes)) {
      event.preventDefault();
      view.setOpen(round, opens);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate(row);
      return;
    }
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(ROW_SELECTOR)];
    const target = moveTarget(event.key, row, rows);
    if (target === undefined) return;
    event.preventDefault();
    target?.focus();
  };

  return (
    <div
      ref={scroller}
      style={{ maxHeight: `${view.share}%` }}
      className="min-h-0 shrink-0 overflow-auto px-2 pt-2 pb-2.5 text-variants-body"
    >
      <div role="tree" aria-label="Rounds" onKeyDown={browse} onClick={click}>
        <CurrentRow data={data} view={view} tabStop={tabStop} />
        <RoundGroup under={null} data={data} view={view} tabStop={tabStop} />
      </div>
    </div>
  );
}

/** The row a key moves focus to; `null` when there is none that way, `undefined` when the key doesn't move. */
function moveTarget(
  key: string,
  row: HTMLElement,
  rows: readonly HTMLElement[],
): HTMLElement | null | undefined {
  const at = rows.indexOf(row);
  switch (key) {
    case "ArrowDown":
      return rows[at + 1] ?? null;
    case "ArrowUp":
      return rows[at - 1] ?? null;
    case "Home":
      return rows[0] ?? null;
    case "End":
      return rows.at(-1) ?? null;
    case "ArrowRight":
      return row.getAttribute("aria-expanded") === "true" ? (rows[at + 1] ?? null) : null;
    case "ArrowLeft":
      return row.parentElement?.closest<HTMLElement>(ROW_SELECTOR) ?? null;
    default:
      return undefined;
  }
}
