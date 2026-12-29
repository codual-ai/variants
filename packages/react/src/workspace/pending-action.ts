import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import type { ActionOutcome, Ask, VariantsSnapshot } from "../types.js";

export const NO_ANSWER = "Codual didn't answer. Try again.";

/** An ask from the ask box, or with one click (Ask again, Redo), then Stop and the queue's Remove, Edit and Start. */
export type PendingKind = "ask" | "oneClickAsk" | "stop" | "unqueue" | "start";

const isAsk = (kind: PendingKind) => kind === "ask" || kind === "oneClickAsk";

/** An action sent from the page, until a snapshot after it shows how it went. */
interface Pending {
  readonly kind: PendingKind;
  /** The variant it acts on, or the ask it stops, takes out of the queue or starts. */
  readonly target: string;
  /** The snapshot when it was sent; a newer one can say how it went. */
  readonly since: VariantsSnapshot;
  /** This action, apart from any other, so a late answer to an earlier one changes nothing. */
  readonly token: symbol;
  /** The ask it started, once the source says, so only that ask showing ends it. */
  readonly askId?: string;
  /** Why the other action waiting beside it failed, once that one's own answer said, so that error isn't its own. */
  readonly othersError?: string;
}

interface Failure {
  readonly kind: PendingKind;
  readonly target: string;
  readonly reason: string;
}

interface Tracked {
  readonly pending: Pending | null;
  /** A Stop, tracked apart so it's never blocked by another click: it's how the user ends a round. */
  readonly stopping: Pending | null;
  /** Why the last ask or change to the queue failed, kept until the next one. */
  readonly failure: Failure | null;
  /** The last ask sent from this page, once it showed. */
  readonly sentAsk: string | null;
}

type Slot = "pending" | "stopping";
const SLOTS: readonly Slot[] = ["pending", "stopping"];
const slotOf = (kind: PendingKind): Slot => (kind === "stop" ? "stopping" : "pending");

/** What an action returns: how it went once the source can say, or nothing when it says only in snapshots. */
type SentAction = Promise<ActionOutcome | undefined> | undefined;

export interface PendingAction {
  /** Whether an action is waiting to show, so no second one starts; only Stop may still start, once. */
  readonly isWaiting: boolean;
  readonly isWaitingFor: (kind: PendingKind, target?: string) => boolean;
  /**
   * Sends an action and tracks it until a snapshot shows it, the source says it was refused, or it waited too long;
   * false, and nothing sent, while another is waiting, or for Stop, while another Stop is.
   */
  readonly run: (kind: PendingKind, target: string, action: () => SentAction) => boolean;
  /** Says why an action that already ended didn't go as it seemed, as if it had failed so. */
  readonly note: (kind: PendingKind, target: string, reason: string) => void;
  /** Why the last ask or change to the queue failed, when no snapshot says so; `null` otherwise. */
  readonly askFailure: string | null;
  /** The last ask sent from this page, once it showed; `null` before one. */
  readonly sentAsk: string | null;
}

/** Whether an action's failure shows above the ask box. */
const showsAboveAskBox = (kind: PendingKind) => isAsk(kind) || kind === "unqueue" || kind === "start";

/** How long an action may wait to show before it counts as failed, so the page never stays busy. */
const PENDING_TIMEOUT_MS = 60_000;

/**
 * The one action sent from the page and not yet seen in a snapshot: an ask, Remove or Edit of a queued ask, or Start;
 * and a Stop, which may join one. A failed one keeps its reason until the next action. A design's Save as branch or
 * Create pull request is tracked apart, in `useDesignActions`.
 */
export function usePendingAction(snapshot: VariantsSnapshot): PendingAction {
  // One state, so an action and its failure always change together.
  const [tracked, setTracked] = useState<Tracked>({
    pending: null,
    stopping: null,
    failure: null,
    sentAsk: null,
  });
  const settled = settle(tracked, snapshot);
  if (settled !== tracked) setTracked(settled);
  const { pending, stopping, failure, sentAsk } = settled;
  useTimeLimit(pending?.token, setTracked);
  useTimeLimit(stopping?.token, setTracked);
  const isWaiting = pending !== null || stopping !== null;
  return {
    isWaiting,
    isWaitingFor: (kind, target) => {
      const action = settled[slotOf(kind)];
      return action?.kind === kind && (target === undefined || action.target === target);
    },
    run: (kind, target, action) => {
      const slot = slotOf(kind);
      if (slot === "stopping" ? stopping !== null : isWaiting) return false;
      const sent: Pending = { kind, target, since: snapshot, token: Symbol(kind) };
      setTracked((current) => ({ ...current, [slot]: sent, failure: null }));
      void Promise.resolve(action()).then((said) => {
        if (said === undefined) return;
        if (!said.ok) return setTracked(endedAs(sent.token, said.reason));
        const { askId } = said;
        if (askId === undefined) return;
        setTracked((current) => {
          const waiting = current[slot];
          return waiting?.token === sent.token ? { ...current, [slot]: { ...waiting, askId } } : current;
        });
      });
      return true;
    },
    note: (kind, target, reason) =>
      setTracked((current) => ({
        ...current,
        failure: failureAfter(current.failure, { kind, target, reason }),
      })),
    askFailure: failure !== null && failure.reason !== snapshot.error ? failure.reason : null,
    sentAsk,
  };
}

/** Ends the action sent as `token` as failed once its time is up, unless it showed first. */
function useTimeLimit(token: symbol | undefined, setTracked: Dispatch<SetStateAction<Tracked>>) {
  useEffect(() => {
    if (token === undefined) return;
    const timer = setTimeout(() => setTracked(endedAs(token, NO_ANSWER)), PENDING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [token, setTracked]);
}

/** The actions waiting as the snapshot leaves them: each done, failed or still waiting. */
function settle(tracked: Tracked, snapshot: VariantsSnapshot): Tracked {
  // With two waiting, an error can't say whose it is, so each waits for its own answer, to show, or its time limit.
  const canFail = tracked.pending === null || tracked.stopping === null;
  return SLOTS.reduce((current, slot) => settledIn(current, slot, snapshot, { canFail }), tracked);
}

/**
 * The action in `slot` as a newer snapshot leaves it. Only an error newer than the one shown when it was sent is its
 * failure; once that one is cleared, or passed by as another's, the same words again are its own.
 */
function settledIn(
  tracked: Tracked,
  slot: Slot,
  snapshot: VariantsSnapshot,
  { canFail }: { readonly canFail: boolean },
): Tracked {
  const action = tracked[slot];
  if (action === null || snapshot === action.since) return tracked;
  if (isDone(action, snapshot))
    return { ...tracked, [slot]: null, sentAsk: startedAsk(action, snapshot) ?? tracked.sentAsk };
  const { error } = snapshot;
  if (error === action.since.error || error === action.othersError) return tracked;
  if (error === null || !canFail) return { ...tracked, [slot]: { ...action, since: snapshot } };
  return endedIn(tracked, slot, error);
}

/** Ends the action sent as `token` as failed, unless it already ended and another took its place. */
const endedAs =
  (token: symbol, reason: string) =>
  (tracked: Tracked): Tracked => {
    const slot = SLOTS.find((each) => tracked[each]?.token === token);
    return slot === undefined ? tracked : endedIn(tracked, slot, reason);
  };

/**
 * Ends the action in `slot` as failed, saying why above the ask box when its failures show there; the other one
 * waiting won't take the same error as its own when it shows.
 */
function endedIn(tracked: Tracked, slot: Slot, reason: string): Tracked {
  const action = tracked[slot];
  if (action === null) return tracked;
  const { kind, target } = action;
  const other = slot === "pending" ? "stopping" : "pending";
  const waiting = tracked[other];
  return {
    ...tracked,
    [slot]: null,
    [other]: waiting && { ...waiting, othersError: reason },
    failure: failureAfter(tracked.failure, { kind, target, reason }),
  };
}

/** The failure kept after `next`: only one that shows above the ask box takes the place of the last. */
const failureAfter = (last: Failure | null, next: Failure) => (showsAboveAskBox(next.kind) ? next : last);

/**
 * The ask an action started, now that it shows: the one the source said, or else the newest from its variant, one
 * that made nothing last, as it may never have shown as running.
 */
function startedAsk({ kind, target, since, askId }: Pending, snapshot: VariantsSnapshot): string | undefined {
  if (!isAsk(kind)) return undefined;
  return askId ?? newAsks(since, snapshot).findLast((ask) => ask.from === target)?.id;
}

/** Every ask on the screen: over, running, waiting, and the latest that made nothing. */
const allAsks = ({ asks, queue, emptyAsk }: VariantsSnapshot) =>
  emptyAsk === null ? [...asks, ...queue.asks] : [...asks, ...queue.asks, emptyAsk.ask];

/** The asks that weren't there `since`; an earlier one ending with nothing made isn't new. */
function newAsks(since: VariantsSnapshot, snapshot: VariantsSnapshot): readonly Ask[] {
  const known = new Set(allAsks(since).map(({ id }) => id));
  return allAsks(snapshot).filter(({ id }) => !known.has(id));
}

const isInQueue = ({ queue }: VariantsSnapshot, askId: string) => queue.asks.some(({ id }) => id === askId);

function isDone({ kind, target, since, askId }: Pending, snapshot: VariantsSnapshot): boolean {
  switch (kind) {
    case "ask":
    case "oneClickAsk":
      return askId === undefined
        ? newAsks(since, snapshot).length > 0
        : allAsks(snapshot).some(({ id }) => id === askId);
    case "unqueue":
      return !isInQueue(snapshot, target);
    case "start":
      return !snapshot.queue.isHeld || !isInQueue(snapshot, target);
    case "stop":
      return snapshot.asks.find((ask) => ask.id === target)?.seconds !== null;
  }
}
