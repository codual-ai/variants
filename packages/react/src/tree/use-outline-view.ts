import { useState } from "react";
import { lineage, type Outline, rowsAbove } from "./outline.js";

/** The tree's first row, which stands for your current screen wherever a round id goes. */
export const CURRENT_ROW = "current";

/** How much of the column the tree may take, in percent. */
export const TREE_SHARE = { min: 15, max: 80, start: 46 } as const;

/** A longer group shows only its newest rounds, and those on the path to the phone or the selected round. */
const LONGEST_GROUP = 8;
const NEWEST_SHOWN = 5;

/** A row to scroll to, and whether focus moves to it: it does when the person asked for it, so focus isn't lost. */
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
  readonly isPathOnly: boolean;
  readonly setPathOnly: (isPathOnly: boolean) => void;
  /** Whether a round shows in the tree: every round, or with Path only, those on the path to the phone. */
  readonly isShown: (round: string) => boolean;
  readonly groupUnder: (round: string | null) => RowGroup;
  /** Shows a group's older rounds too, moving focus to the first. */
  readonly showOlder: (round: string | null) => void;
  readonly collapseAll: () => void;
  /** Opens the rounds grown from a design, and the rounds above it, and asks the tree to scroll to the first. */
  readonly showGrownFrom: (design: string) => void;
  /** The row the tree should scroll to next, as a fresh object each time it is asked for. */
  readonly reveal: Reveal;
  /** How much of the column the tree may take, in percent. */
  readonly share: number;
  readonly setShare: (share: number) => void;
}

/**
 * What the right column shows: the selected round, which rounds are open, Path only, and the tree's share of the
 * column. A new round, or a different round's variant on the phone, selects that round; otherwise the row the person
 * picked stays selected.
 */
export function useOutlineView(outline: Outline, phoneRound: string | null): OutlineView {
  const newest = [...outline.rounds.keys()].at(-1) ?? null;
  const following = phoneRound ?? newest ?? CURRENT_ROW;
  const [chosen, setChosen] = useState<string>(following);
  const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [fullGroups, setFullGroups] = useState<ReadonlySet<string | null>>(new Set());
  const [isPathOnly, setPathOnly] = useState(false);
  const [reveal, setReveal] = useState<Reveal>(() => ({ round: following, takesFocus: false }));
  const [share, setShareState] = useState<number>(TREE_SHARE.start);
  const openAll = (rounds: readonly string[]) =>
    setOpened((current) => new Map([...current, ...rounds.map((round) => [round, true] as const)]));
  const showAll = (group: string | null) => setFullGroups((current) => new Set(current).add(group));
  const onPath = new Set(lineage(outline, phoneRound));
  // Selects a round and makes sure its row shows: Path only would hide one off the path.
  const goTo = (round: string, takesFocus: boolean) => {
    if (round !== CURRENT_ROW && !onPath.has(round)) setPathOnly(false);
    setChosen(round);
    openAll(rowsAbove(outline, round));
    setReveal({ round, takesFocus });
  };
  const [seen, setSeen] = useState({ phoneRound, newest });
  if (seen.phoneRound !== phoneRound || seen.newest !== newest) {
    const next = seen.newest !== newest && newest !== null ? newest : (phoneRound ?? CURRENT_ROW);
    setSeen({ phoneRound, newest });
    goTo(next, false);
  }
  const selected = chosen === CURRENT_ROW || outline.rounds.has(chosen) ? chosen : following;
  const toSelected = new Set(lineage(outline, selected));
  const openByDefault = new Set([...onPath, ...rowsAbove(outline, selected)]);
  const isShown = (round: string) => !isPathOnly || onPath.has(round);
  const groupUnder = (under: string | null): RowGroup => {
    const rounds = (outline.rowsUnder.get(under) ?? []).filter(isShown);
    if (rounds.length <= LONGEST_GROUP || fullGroups.has(under)) return { rounds, older: new Set() };
    const older = rounds
      .slice(0, -NEWEST_SHOWN)
      .filter((round) => !onPath.has(round) && !toSelected.has(round));
    return { rounds, older: new Set(older) };
  };
  return {
    selected,
    select: (round) => goTo(round, true),
    ledToSelected: (round) => round !== selected && toSelected.has(round),
    isOpen: (round) => opened.get(round) ?? openByDefault.has(round),
    setOpen: (round, isOpen) => setOpened((current) => new Map(current).set(round, isOpen)),
    isPathOnly,
    setPathOnly,
    isShown,
    groupUnder,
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
      const place = first === undefined ? undefined : outline.rounds.get(first)?.place;
      if (first === undefined || place === undefined) return;
      setPathOnly(false);
      openAll(rowsAbove(outline, first));
      showAll(place.under);
      setReveal({ round: first, takesFocus: false });
    },
    reveal,
    share,
    setShare: (next) => setShareState(Math.min(TREE_SHARE.max, Math.max(TREE_SHARE.min, next))),
  };
}
