import { useState } from "react";
import type { ShownAsk } from "../shown-asks.js";

/** An ask in the thread, and the one of its variants the next ask grew from; `null` for the last ask. */
export interface Turn {
  readonly ask: ShownAsk;
  readonly wentOn: string | null;
}

/** What the thread follows. */
interface Followed {
  readonly screen: string;
  readonly asks: readonly ShownAsk[];
  /** The archived rounds' ids, which are no new asks once restored. */
  readonly archived: readonly string[];
  /** What's on the phone, and your current screen, where every thread starts. */
  readonly shown: string;
  readonly root: string;
}

interface Held {
  readonly screen: string;
  readonly shown: string;
  /** The thread's last ask; `null` for none. */
  readonly tip: string | null;
  /** The asks seen so far, which tells a new one. */
  readonly known: ReadonlySet<string>;
  /** The rounds someone went on from that show all their variants. */
  readonly opened: ReadonlySet<string>;
}

/** The asks that led to `tip`, oldest first, ending with it. */
function turnsTo(asks: readonly ShownAsk[], tip: string | null): readonly Turn[] {
  const byId = new Map(asks.map((ask) => [ask.id, ask]));
  const turns: Turn[] = [];
  let wentOn: string | null = null;
  for (let ask = byId.get(tip ?? ""); ask !== undefined; ask = byId.get(ask.place.parent ?? "")) {
    turns.push({ ask, wentOn });
    wentOn = ask.from;
  }
  return turns.reverse();
}

const roundOf = (asks: readonly ShownAsk[], variant: string) =>
  asks.find((ask) => ask.variants.includes(variant))?.id ?? null;

/** The thread that opens on `shown`: up to the newest ask, if it grew from it, or else to the one that made it. */
function tipAt(asks: readonly ShownAsk[], shown: string): string | null {
  const newest = asks.at(-1);
  return newest?.from === shown ? newest.id : roundOf(asks, shown);
}

const opening = ({ screen, asks, archived, shown }: Followed): Held => ({
  screen,
  shown,
  tip: tipAt(asks, shown),
  known: new Set([...asks.map(({ id }) => id), ...archived]),
  opened: new Set(),
});

const has = (turns: readonly Turn[], variant: string) =>
  turns.some(({ ask }) => ask.variants.includes(variant));

/**
 * The thread after what it follows changed; the same one when nothing did. A new ask that grows from it joins it,
 * leaving out what came after where it grew from, and folds that round. Looking back keeps it; the phone showing
 * something off it starts the thread that led there. A round whose other variant is on the phone opens.
 */
function heldAfter(was: Held, now: Followed): Held {
  if (was.screen !== now.screen) return opening(now);
  const { asks, shown, root } = now;
  const fresh = asks.filter(({ id }) => !was.known.has(id));
  let { tip } = was;
  const opened = new Set(was.opened);
  if (tip !== null && !asks.some(({ id, isArchived }) => id === tip && !isArchived)) tip = tipAt(asks, shown);
  for (const ask of fresh) {
    // One from your current screen joins only while it's on the phone: another window or chat could have sent it.
    const joins = ask.from === root ? shown === root : has(turnsTo(asks, tip), ask.from);
    if (!joins) continue;
    tip = ask.id;
    const grewFrom = roundOf(asks, ask.from);
    if (grewFrom !== null) opened.delete(grewFrom);
  }
  const turns = turnsTo(asks, tip);
  if (shown !== was.shown && shown !== root && !has(turns, shown)) tip = tipAt(asks, shown);
  const hidden = turns.find(
    ({ ask, wentOn }) => wentOn !== null && wentOn !== shown && ask.variants.includes(shown),
  );
  if (hidden !== undefined) opened.add(hidden.ask.id);
  const isSame = opened.size === was.opened.size && [...opened].every((round) => was.opened.has(round));
  if (fresh.length === 0 && tip === was.tip && shown === was.shown && isSame) return was;
  // An archived round that's gone from the asks stays known, so restoring it isn't a new ask.
  const known = new Set([...was.known, ...asks.map(({ id }) => id)]);
  return { screen: now.screen, shown, tip, known, opened };
}

/** The thread in view, each screen's own, held while the page is open: the asks on the path to what's on the phone. */
export function useThread(now: Followed) {
  const [held, setHeld] = useState(() => opening(now));
  const thread = heldAfter(held, now);
  if (thread !== held) setHeld(thread);
  const { tip, opened } = thread;
  return {
    turns: turnsTo(now.asks, tip),
    /** Whether an ask from `variant` goes on from the thread's end, leaving none of it out. */
    goesOnFrom: (variant: string) => roundOf(now.asks, variant) === tip,
    /** Whether a round someone went on from shows all its variants, not only the one they chose. */
    isOpen: (round: string) => opened.has(round),
    setOpen: (round: string, isOpen: boolean) =>
      setHeld((current) => {
        const next = new Set([...current.opened].filter((each) => each !== round));
        return { ...current, opened: isOpen ? next.add(round) : next };
      }),
  };
}

export type ThreadState = ReturnType<typeof useThread>;
