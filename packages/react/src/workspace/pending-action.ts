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
  /** Why the last action failed, kept until the next one. */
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
  const settled = SLOTS.reduce((each, slot) => settledIn(each, slot, snapshot), tracked);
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
      setTracked((current) => ({ ...current, failure: { kind, target, reason } })),
    askFailure:
      failure !== null && showsAboveAskBox(failure.kind) && failure.reason !== snapshot.error
        ? failure.reason
        : null,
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

/**
 * The action in `slot` as the snapshot leaves it: ended, done or failed, or still waiting. Once the error showing
 * when it was sent is cleared, the same words again are this action's own failure.
 */
function settledIn(tracked: Tracked, slot: Slot, snapshot: VariantsSnapshot): Tracked {
  const action = tracked[slot];
  if (action === null) return tracked;
  const outcome = outcomeOf(action, snapshot);
  if (outcome === "waiting") {
    const isErrorCleared = action.since.error !== null && snapshot.error === null;
    return isErrorCleared ? { ...tracked, [slot]: { ...action, since: snapshot } } : tracked;
  }
  if (outcome === "done")
    return { ...tracked, [slot]: null, sentAsk: startedAsk(action, snapshot) ?? tracked.sentAsk };
  return {
    ...tracked,
    [slot]: null,
    failure: { kind: action.kind, target: action.target, reason: outcome.failed },
  };
}

/** Ends the action sent as `token` as failed, unless it already ended and another took its place. */
const endedAs =
  (token: symbol, reason: string) =>
  (tracked: Tracked): Tracked => {
    const slot = SLOTS.find((each) => tracked[each]?.token === token);
    const action = slot === undefined ? null : tracked[slot];
    if (slot === undefined || action === null) return tracked;
    return { ...tracked, [slot]: null, failure: { kind: action.kind, target: action.target, reason } };
  };

/**
 * How a pending action went, once a newer snapshot says: done, failed with why, or still waiting. Only an error
 * newer than the one shown when it was sent is its failure.
 */
function outcomeOf(
  pending: Pending,
  snapshot: VariantsSnapshot,
): "waiting" | "done" | { readonly failed: string } {
  if (snapshot === pending.since) return "waiting";
  if (isDone(pending, snapshot)) return "done";
  const { error } = snapshot;
  if (error === null || error === pending.since.error) return "waiting";
  return { failed: error };
}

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
