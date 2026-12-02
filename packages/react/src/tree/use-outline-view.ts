import { useState } from "react";
import { lineage, type Outline, rowsAbove } from "./outline.js";

/** The tree's first row, which stands for your current screen wherever a round id goes. */
export const CURRENT_ROW = "current";

/**
 * A longer group hides one run of its older rounds, so the numbers shown never skip without saying so: the longest
 * with none that led to the phone, to the selected round or to the newest, which scrolls into view.
 */
const LONGEST_GROUP = 8;
const NEWEST_SHOWN = 5;
/** "Show 1 older" would take the place of the one row it hides. */
const SHORTEST_RUN = 2;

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
  /** Selects a round, putting one of its variants on the phone. */
  readonly select: (round: string) => void;
  /** Selects a round and moves focus to its row, for a control that leaves the tree's view to show it. */
  readonly show: (round: string) => void;
  /** Whether the selected round grew, at some remove, from this one. */
  readonly ledToSelected: (round: string) => boolean;
  readonly isOpen: (round: string) => boolean;
  readonly setOpen: (round: string, isOpen: boolean) => void;
  /** Whether the section has the whole column, in place of the tree. */
  readonly isExpanded: boolean;
  readonly setExpanded: (isExpanded: boolean) => void;
  /** With Path only, the tree shows just the rounds that led to the selected one. */
  readonly isPathOnly: boolean;
  /** Turns it on or off, showing the tree. */
  readonly setPathOnly: (isPathOnly: boolean) => void;
  readonly groupUnder: (round: string | null) => RowGroup;
  /** Whether the selected round's row is in the tree now, with every row it is nested in open. */
  readonly isSelectedVisible: boolean;
  /** Shows a group's older rounds too, moving focus to the first. */
  readonly showOlder: (round: string | null) => void;
  /** Folds the rounds that didn't lead to the selected one, showing the tree. */
  readonly collapseAll: () => void;
  /** The row the tree should scroll to next, as a fresh object each time it is asked for. */
  readonly reveal: Reveal;
}

interface OutlineViewInput {
  readonly outline: Outline;
  /** The variant on the phone, and the round that holds it; `null` while it shows your current screen. */
  readonly previewing: string;
  readonly phoneRound: string | null;
  /** The variant that selecting a round puts on the phone; `undefined` while it has none to show. */
  readonly variantFor: (round: string) => string | undefined;
  readonly onPreview: (variantId: string) => void;
}

/** The longest run of neighbors that `fits`, the first when several are as long. */
function longestRun(rounds: readonly string[], fits: (round: string) => boolean): readonly string[] {
  let longest: readonly string[] = [];
  let run: string[] = [];
  for (const round of rounds) {
    if (fits(round)) run.push(round);
    else run = [];
    if (run.length > longest.length) longest = run;
  }
  return longest;
}

/**
 * What the tree shows: the selected round, which rounds are open, and Path only. The selected round is the phone's,
 * except one picked before it has anything to show, until the phone changes: the phone never changes by itself. A new
 * round only scrolls into view.
 */
export function useOutlineView(input: OutlineViewInput): OutlineView {
  const { outline, previewing, phoneRound, variantFor, onPreview } = input;
  const newest = [...outline.rounds.keys()].at(-1) ?? null;
  const following = phoneRound ?? CURRENT_ROW;
  const [empty, setEmpty] = useState<string | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(lineage(outline, phoneRound ?? newest)),
  );
  const [fullGroups, setFullGroups] = useState<ReadonlySet<string | null>>(new Set());
  const [isExpanded, setExpanded] = useState(false);
  const [isPathOnly, setPathOnly] = useState(false);
  const [reveal, setReveal] = useState<Reveal>(() => ({
    round: phoneRound ?? newest ?? CURRENT_ROW,
    takesFocus: false,
  }));
  // Scrolls to a round's row, opening what it is nested in.
  const goTo = (round: string) => {
    setOpened((current) => new Set([...current, ...rowsAbove(outline, round)]));
    setReveal({ round, takesFocus: false });
  };
  const select = (round: string) => {
    const variant = variantFor(round);
    setEmpty(variant === undefined ? round : null);
    if (variant !== undefined) onPreview(variant);
    goTo(round);
  };
  const [seen, setSeen] = useState({ previewing, newest });
  if (seen.previewing !== previewing || seen.newest !== newest) {
    // With the newest gone, as an ask that made nothing is, the one before it isn't new.
    const isNew = seen.newest === null || outline.rounds.has(seen.newest);
    const next = isNew && seen.newest !== newest && newest !== null ? newest : following;
    setSeen({ previewing, newest });
    if (seen.previewing !== previewing) setEmpty(null);
    if (reveal.round !== next) goTo(next);
  }
  const selected = empty !== null && outline.rounds.has(empty) ? empty : following;
  const onPath = new Set(lineage(outline, selected));
  const kept = new Set([...onPath, ...lineage(outline, phoneRound), ...lineage(outline, newest)]);
  const isOpen = (round: string) => opened.has(round);
  const groupUnder = (under: string | null): RowGroup => {
    const rounds = (outline.rowsUnder.get(under) ?? []).filter((round) => !isPathOnly || onPath.has(round));
    if (rounds.length <= LONGEST_GROUP || fullGroups.has(under)) return { rounds, older: new Set() };
    const older = longestRun(rounds.slice(0, -NEWEST_SHOWN), (round) => !kept.has(round));
    return { rounds, older: new Set(older.length < SHORTEST_RUN ? [] : older) };
  };
  return {
    selected,
    select,
    show: (round) => {
      select(round);
      setReveal({ round, takesFocus: true });
    },
    ledToSelected: (round) => round !== selected && onPath.has(round),
    isOpen,
    setOpen: (round, isRoundOpen) =>
      setOpened((current) => {
        const next = new Set(current);
        if (isRoundOpen) next.add(round);
        else next.delete(round);
        return next;
      }),
    isExpanded,
    setExpanded,
    isPathOnly,
    setPathOnly: (isOn) => {
      setPathOnly(isOn);
      setExpanded(false);
    },
    groupUnder,
    isSelectedVisible: rowsAbove(outline, selected).every(isOpen),
    showOlder: (under) => {
      const [first] = groupUnder(under).older;
      setFullGroups((current) => new Set(current).add(under));
      if (first !== undefined) setReveal({ round: first, takesFocus: true });
    },
    collapseAll: () => {
      setOpened(new Set(rowsAbove(outline, selected)));
      setFullGroups(new Set());
      setExpanded(false);
    },
    reveal,
  };
}
