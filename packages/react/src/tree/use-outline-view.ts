import { useEffect, useState } from "react";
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
  /** Selects a round, putting one of its variants on the phone. */
  readonly select: (round: string) => void;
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

/**
 * What the tree shows: the selected round, which rounds are open, and Path only. The selected round is the phone's,
 * except one picked before it has anything to show: that one waits, and goes on the phone once it can, unless the
 * phone changes first. A new round only scrolls into view.
 */
export function useOutlineView(input: OutlineViewInput): OutlineView {
  const { outline, previewing, phoneRound, variantFor, onPreview } = input;
  const newest = [...outline.rounds.keys()].at(-1) ?? null;
  const following = phoneRound ?? CURRENT_ROW;
  const [waiting, setWaiting] = useState<string | null>(null);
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
    setWaiting(variant === undefined ? round : null);
    if (variant !== undefined) onPreview(variant);
    goTo(round);
  };
  const [seen, setSeen] = useState({ previewing, newest });
  if (seen.previewing !== previewing || seen.newest !== newest) {
    const next = seen.newest !== newest && newest !== null ? newest : following;
    setSeen({ previewing, newest });
    if (seen.previewing !== previewing) setWaiting(null);
    if (reveal.round !== next) goTo(next);
  }
  const ready = waiting === null ? undefined : variantFor(waiting);
  useEffect(() => {
    if (ready !== undefined) onPreview(ready);
  }, [ready, onPreview]);
  const selected = waiting !== null && outline.rounds.has(waiting) ? waiting : following;
  const onPath = new Set(lineage(outline, selected));
  const isOpen = (round: string) => opened.has(round);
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
    select,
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
