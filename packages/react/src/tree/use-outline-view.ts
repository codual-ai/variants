import { useState } from "react";
import { lineage, type Outline, rowsAbove } from "./outline.js";

/** The tree's first row, which stands for your current screen wherever a round id goes. */
export const CURRENT_ROW = "current";

/** A longer group hides its older rounds, except those others grew from, the phone's and the selected one. */
const LONGEST_GROUP = 8;
const NEWEST_SHOWN = 5;

/** A row to scroll to, and whether focus moves to it: it does when the person asked to see it. */
interface Reveal {
  readonly round: string;
  readonly takesFocus: boolean;
}

/** The rounds nested under one round, or at the top, as the tree shows them. */
interface RowGroup {
  /** Every round the group holds now, the older ones behind "Show older" included. */
  readonly rounds: readonly string[];
  /** The ones behind "Show older". */
  readonly older: ReadonlySet<string>;
}

export interface OutlineView {
  /** The round shown in the section under the tree, or `CURRENT_ROW`. */
  readonly selected: string;
  readonly select: (round: string) => void;
  /** Whether the selected round grew, at some remove, from this one. */
  readonly ledToSelected: (round: string) => boolean;
  readonly isOpen: (round: string) => boolean;
  readonly setOpen: (round: string, isOpen: boolean) => void;
  /** With Path only, the tree shows just the rounds on the path to the phone. */
  readonly isPathOnly: boolean;
  readonly setPathOnly: (isPathOnly: boolean) => void;
  readonly groupUnder: (round: string | null) => RowGroup;
  /** Whether the selected round's row is in the tree now, with every row it is nested in open. */
  readonly isSelectedVisible: boolean;
  /** Shows a group's older rounds too, moving focus to the first. */
  readonly showOlder: (round: string | null) => void;
  readonly collapseAll: () => void;
  /** Opens the rounds grown from a design, and moves focus to the first. */
  readonly showGrownFrom: (design: string) => void;
  /** The row the tree should scroll to next, as a fresh object each time it is asked for. */
  readonly reveal: Reveal;
}

/**
 * What the tree shows: the selected round, which rounds are open, and Path only. A new round, or a different round's
 * variant on the phone, selects that round; otherwise the row the person picked stays selected.
 */
export function useOutlineView(outline: Outline, phoneRound: string | null): OutlineView {
  const newest = [...outline.rounds.keys()].at(-1) ?? null;
  const following = phoneRound ?? newest ?? CURRENT_ROW;
  const [chosen, setChosen] = useState<string>(following);
  const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [fullGroups, setFullGroups] = useState<ReadonlySet<string | null>>(new Set());
  const [isPathOnly, setPathOnly] = useState(false);
  const [reveal, setReveal] = useState<Reveal>(() => ({ round: following, takesFocus: false }));
  const openAll = (rounds: readonly string[]) =>
    setOpened((current) => new Map([...current, ...rounds.map((round) => [round, true] as const)]));
  const showAll = (group: string | null) => setFullGroups((current) => new Set(current).add(group));
  const onPath = new Set(lineage(outline, phoneRound));
  // Scrolls to a round's row, opening what it is nested in; Path only would hide one off the path.
  const goTo = (round: string, { takesFocus = false } = {}) => {
    if (round !== CURRENT_ROW && !onPath.has(round)) setPathOnly(false);
    openAll(rowsAbove(outline, round));
    setReveal({ round, takesFocus });
  };
  const [seen, setSeen] = useState({ phoneRound, newest });
  if (seen.phoneRound !== phoneRound || seen.newest !== newest) {
    const next = seen.newest !== newest && newest !== null ? newest : (phoneRound ?? CURRENT_ROW);
    setSeen({ phoneRound, newest });
    setChosen(next);
    goTo(next);
  }
  const selected = chosen === CURRENT_ROW || outline.rounds.has(chosen) ? chosen : following;
  const toSelected = new Set(lineage(outline, selected));
  const openByDefault = new Set([...onPath, ...rowsAbove(outline, selected)]);
  const isOpen = (round: string) => opened.get(round) ?? openByDefault.has(round);
  const groupUnder = (under: string | null): RowGroup => {
    const rounds = (outline.rowsUnder.get(under) ?? []).filter((round) => !isPathOnly || onPath.has(round));
    if (rounds.length <= LONGEST_GROUP || fullGroups.has(under)) return { rounds, older: new Set() };
    // Every round on the path to the phone or the selected one has rounds grown from it, except those two.
    const older = rounds
      .slice(0, -NEWEST_SHOWN)
      .filter((round) => !outline.childrenOf.has(round) && round !== phoneRound && round !== selected);
    return { rounds, older: new Set(older) };
  };
  return {
    selected,
    select: (round) => {
      setChosen(round);
      goTo(round);
    },
    ledToSelected: (round) => round !== selected && toSelected.has(round),
    isOpen,
    setOpen: (round, isRoundOpen) => setOpened((current) => new Map(current).set(round, isRoundOpen)),
    isPathOnly,
    setPathOnly,
    groupUnder,
    isSelectedVisible: (!isPathOnly || onPath.has(selected)) && rowsAbove(outline, selected).every(isOpen),
    showOlder: (under) => {
      const [first] = groupUnder(under).older;
      showAll(under);
      if (first !== undefined) setReveal({ round: first, takesFocus: true });
    },
    collapseAll: () => {
      const above = new Set(phoneRound === null ? [] : rowsAbove(outline, phoneRound));
      setOpened(new Map([...outline.rounds.keys()].map((round) => [round, above.has(round)])));
      setFullGroups(new Set());
    },
    showGrownFrom: (design) => {
      const first = outline.grownFrom.get(design)?.[0];
      if (first === undefined) return;
      setPathOnly(false);
      showAll(outline.rounds.get(first)?.place.under ?? null);
      goTo(first, { takesFocus: true });
    },
    reveal,
  };
}
