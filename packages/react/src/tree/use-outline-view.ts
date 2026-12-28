import { useState } from "react";
import { inTreeOrder, isKept, lineage, type Outline, rowsAbove } from "./outline.js";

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

/** A round kept selected while the phone shows something else. */
interface Held {
  readonly round: string;
  /** The original picked from its cards, which keeps it selected while the phone shows it; `null` if none was. */
  readonly original: string | null;
}

/** The rounds nested under one round, or at the top, as the tree shows them. */
interface RowGroup {
  /** Every round the group holds now, the older ones behind "Show older" included. */
  readonly rounds: readonly string[];
  /** The ones behind "Show older". */
  readonly older: ReadonlySet<string>;
}

/**
 * Starred: while it's on, only the rounds with a starred design show, and only their starred cards, after each round's
 * original.
 */
export interface StarredView {
  /** How many designs on this screen are starred. */
  readonly count: number;
  readonly isOnly: boolean;
  /** Turns it on or off, showing the tree; the phone stays as it is. */
  readonly setOnly: (isOnly: boolean) => void;
  /** The rounds with a starred design, in tree order; with Path only, just those on the path. */
  readonly rounds: ReadonlySet<string>;
}

export interface OutlineView {
  /** The round shown in the section under the tree, or `CURRENT_ROW`. */
  readonly selected: string;
  /** Selects a round, putting one of its variants on the phone, except while comparing. */
  readonly select: (round: string) => void;
  /** Selects a round and moves focus to its row, for a control that leaves the tree's view to show it. */
  readonly show: (round: string) => void;
  /** Puts the selected round's original on the phone, or beside it while comparing; the round stays selected. */
  readonly previewOriginal: (variantId: string) => void;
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
  /** `null` when the source can't star. */
  readonly starred: StarredView | null;
  /** Whether the tree starts with your current screen's row: not with Starred on, nor where a host hides it. */
  readonly showsCurrentRow: boolean;
  /** Whether a round shows only because a starred or kept one is nested in it, and isn't to be selected. */
  readonly isContext: (round: string) => boolean;
  /** Whether a variant's card shows: with Starred on and something to show, only starred ones do. */
  readonly showsCard: (variantId: string) => boolean;
  /** The tree's first row now. */
  readonly firstRow: string;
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
  /** Whether Compare is on: selecting a round then only shows its cards. */
  readonly isComparing: boolean;
  readonly phoneRound: string | null;
  /** The starred variants; `null` when the source can't star. */
  readonly starred: ReadonlySet<string> | null;
  /**
   * Whether every round has a row for now, as while choosing what to archive: Path only and Starred are off, every
   * round is open and none is behind "Show older". What was set before comes back after.
   */
  readonly showsEveryRow: boolean;
  /** Whether the tree starts with your current screen's row; a host's live phone may show it instead. */
  readonly showsCurrentScreen: boolean;
  /** The variant, of those whose cards show, that selecting a round puts on the phone; `undefined` while none can. */
  readonly variantFor: (round: string, showsCard: (variantId: string) => boolean) => string | undefined;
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

/** A group's first round that has a row, not one behind "Show older". */
const firstShownRound = ({ rounds, older }: RowGroup) =>
  rounds.find((round) => !older.has(round)) ?? CURRENT_ROW;

/**
 * What the tree shows: the selected round, which rounds are open, Path only and Starred. The selected round is the
 * phone's, with three exceptions, as the phone never changes by itself. One picked before it has anything to show stays
 * until the phone changes. One whose original was put on the phone from its cards stays while the phone shows it. One
 * picked while comparing stays until Compare ends. With Starred on, the first starred round stands in for one without a
 * starred design. A new round only scrolls into view.
 */
export function useOutlineView(input: OutlineViewInput): OutlineView {
  const {
    outline,
    previewing,
    isComparing,
    phoneRound,
    starred,
    showsEveryRow,
    showsCurrentScreen,
    variantFor,
    onPreview,
  } = input;
  const newest = [...outline.rounds.keys()].at(-1) ?? null;
  const following = phoneRound ?? CURRENT_ROW;
  const [held, setHeld] = useState<Held | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(lineage(outline, phoneRound ?? newest)),
  );
  const [fullGroups, setFullGroups] = useState<ReadonlySet<string | null>>(new Set());
  const [wantsExpanded, setExpanded] = useState(false);
  const [wantsPathOnly, setPathOnly] = useState(false);
  const [wantsStarredOnly, setStarredOnly] = useState(false);
  const isExpanded = wantsExpanded && !showsEveryRow;
  const isPathOnly = wantsPathOnly && !showsEveryRow;
  const isStarredOnly = wantsStarredOnly && !showsEveryRow;
  // Starred hides it too, since your current screen has no star.
  const showsCurrentRow = showsCurrentScreen && !isStarredOnly;
  const [reveal, setReveal] = useState<Reveal>(() => ({
    round: phoneRound ?? newest ?? CURRENT_ROW,
    takesFocus: false,
  }));
  // Scrolls to a round's row, opening what it is nested in.
  const goTo = (round: string) => {
    setOpened((current) => new Set([...current, ...rowsAbove(outline, round)]));
    setReveal({ round, takesFocus: false });
  };
  const isHeldGone = held !== null && held.round !== CURRENT_ROW && !isKept(outline, held.round);
  // An archived round doesn't come back selected when it is restored.
  if (isHeldGone) setHeld(null);
  const followed = held === null || isHeldGone ? following : held.round;
  const onPath = new Set(lineage(outline, followed));
  const starredIds = [...(starred ?? [])].filter((id) => outline.roundOf.has(id));
  const roundsWithStar = new Set(starredIds.map((id) => outline.roundOf.get(id)));
  const starredRounds = new Set(
    inTreeOrder(outline).filter((round) => (!isPathOnly || onPath.has(round)) && roundsWithStar.has(round)),
  );
  const starredRows = new Set([...starredRounds].flatMap((round) => [round, ...rowsAbove(outline, round)]));
  const isFiltered = isStarredOnly && starredRounds.size > 0;
  const showsCard = (id: string) => !isFiltered || starred?.has(id) === true;
  const [firstStarred = followed] = starredRounds;
  const selected = isFiltered && !starredRounds.has(followed) ? firstStarred : followed;
  const ledHere = new Set(lineage(outline, selected));
  const select = (round: string) => {
    const isStarred = starredRounds.has(round);
    // A round Starred hides, as the thread can show, shows with it off.
    if (isFiltered && !isStarred) setStarredOnly(false);
    const variant = isComparing ? undefined : variantFor(round, isStarred ? showsCard : () => true);
    setHeld(variant === undefined ? { round, original: null } : null);
    if (variant !== undefined) onPreview(variant);
    goTo(round);
  };
  const [seen, setSeen] = useState({ previewing, newest, isComparing });
  if (seen.previewing !== previewing || seen.newest !== newest || seen.isComparing !== isComparing) {
    // With the newest gone, as an ask that made nothing is, the one before it isn't new.
    const isNew = seen.newest === null || outline.rounds.has(seen.newest);
    // Compare starting or ending leaves the phone as it is, so its original keeps the round too.
    const phoneShowsHeldOriginal = held?.original === previewing;
    const shown = phoneShowsHeldOriginal ? held.round : following;
    const next = isNew && seen.newest !== newest && newest !== null ? newest : shown;
    setSeen({ previewing, newest, isComparing });
    if (!phoneShowsHeldOriginal && (seen.previewing !== previewing || seen.isComparing !== isComparing))
      setHeld(null);
    if (reveal.round !== next) goTo(next);
  }
  const kept = new Set([...ledHere, ...lineage(outline, phoneRound), ...lineage(outline, newest)]);
  const isOpen = (round: string) => showsEveryRow || opened.has(round);
  const groupUnder = (under: string | null): RowGroup => {
    const rounds = (outline.rowsUnder.get(under) ?? []).filter(
      (round) => (!isPathOnly || onPath.has(round)) && (!isStarredOnly || starredRows.has(round)),
    );
    // Starred is short enough to show in full.
    if (rounds.length <= LONGEST_GROUP || fullGroups.has(under) || isStarredOnly || showsEveryRow)
      return { rounds, older: new Set() };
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
    previewOriginal: (variantId) => {
      setHeld({ round: selected, original: variantId });
      onPreview(variantId);
    },
    ledToSelected: (round) => round !== selected && ledHere.has(round),
    isOpen,
    setOpen: (round, isRoundOpen) => {
      // Every round stays open for now, and what was open before comes back as it was.
      if (showsEveryRow) return;
      setOpened((current) => {
        const next = new Set(current);
        if (isRoundOpen) next.add(round);
        else next.delete(round);
        return next;
      });
    },
    isExpanded,
    setExpanded,
    isPathOnly,
    setPathOnly: (isOn) => {
      setPathOnly(isOn);
      setExpanded(false);
    },
    starred: starred && {
      count: starredIds.length,
      isOnly: isStarredOnly,
      setOnly: (isOn) => {
        setStarredOnly(isOn);
        setExpanded(false);
        if (!isOn) return;
        setOpened((current) => new Set([...current, ...starredRows]));
        setReveal({ round: starredRounds.has(followed) ? followed : firstStarred, takesFocus: false });
      },
      rounds: starredRounds,
    },
    isContext: (round) =>
      outline.rounds.get(round)?.isArchived === true || (isStarredOnly && !starredRounds.has(round)),
    showsCard,
    showsCurrentRow,
    firstRow: showsCurrentRow ? CURRENT_ROW : firstShownRound(groupUnder(null)),
    groupUnder,
    isSelectedVisible:
      (selected !== CURRENT_ROW || showsCurrentRow) && rowsAbove(outline, selected).every(isOpen),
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
