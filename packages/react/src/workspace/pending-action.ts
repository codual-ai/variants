import { useEffect, useState } from "react";
import type { VariantAction } from "../asks/variant-actions.js";
import type { ActionOutcome, VariantsSnapshot } from "../types.js";

/** How long an action may wait to show before it counts as failed, so the page never stays busy. */
const PENDING_TIMEOUT_MS = 60_000;
export const NO_ANSWER = "Codual didn't answer. Try again.";

export type PendingKind = "ask" | "use" | "undo" | "stop";

/** An action sent from the page, until a snapshot after it shows how it went. */
interface Pending {
  readonly kind: PendingKind;
  /** The variant it acts on, or the ask it stops. */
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
  /** Why the last action failed, kept until the next one. */
  readonly failure: Failure | null;
  /** The last ask sent from this page, once it showed. */
  readonly sentAsk: string | null;
}

/** What an action returns: how it went once the source can say, or nothing when it says only in snapshots. */
type SentAction = Promise<ActionOutcome | undefined> | undefined;

export interface PendingAction {
  /** Whether an action is waiting to show, so no second one starts. */
  readonly isWaiting: boolean;
  readonly isWaitingFor: (kind: PendingKind, target?: string) => boolean;
  /**
   * Sends an action and tracks it until a snapshot shows it, the source says it was refused, or it waited too long;
   * false, and nothing sent, while another is waiting.
   */
  readonly run: (kind: PendingKind, target: string, action: () => SentAction) => boolean;
  /** What is said above the phone about the variant's Apply to code or Undo: working, why it failed, or nothing. */
  readonly actionOf: (variantId: string) => VariantAction;
  /** Why the last ask failed, when no snapshot says so; `null` otherwise. */
  readonly askFailure: string | null;
  /** The last ask sent from this page, once it showed; `null` before one. */
  readonly sentAsk: string | null;
}

/**
 * The one action sent from the page and not yet seen in a snapshot: an ask, Apply to code, Undo or Stop. A failed one
 * keeps its reason until the next action.
 */
export function usePendingAction(snapshot: VariantsSnapshot): PendingAction {
  // One state, so an action and its failure always change together.
  const [{ pending, failure, sentAsk }, setTracked] = useState<Tracked>({
    pending: null,
    failure: null,
    sentAsk: null,
  });
  const outcome = pending === null ? "waiting" : outcomeOf(pending, snapshot);
  // Once the error showing when it was sent is cleared, the same words again are this action's own failure.
  const isErrorCleared = pending !== null && pending.since.error !== null && snapshot.error === null;
  if (pending !== null && outcome === "waiting" && isErrorCleared)
    setTracked({ pending: { ...pending, since: snapshot }, failure, sentAsk });
  if (pending !== null && outcome !== "waiting") {
    const failed =
      outcome === "done" ? null : { kind: pending.kind, target: pending.target, reason: outcome.failed };
    const started = outcome === "done" ? startedAsk(pending, snapshot) : undefined;
    setTracked({ pending: null, failure: failed, sentAsk: started ?? sentAsk });
  }
  const token = pending?.token;
  useEffect(() => {
    if (token === undefined) return;
    // Its time is up: it ends as failed, unless it showed first.
    const timer = setTimeout(() => setTracked(endedAs(token, NO_ANSWER)), PENDING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [token]);
  return {
    isWaiting: pending !== null,
    isWaitingFor: (kind, target) =>
      pending?.kind === kind && (target === undefined || pending.target === target),
    run: (kind, target, action) => {
      if (pending !== null) return false;
      const sent: Pending = { kind, target, since: snapshot, token: Symbol(kind) };
      setTracked({ pending: sent, failure: null, sentAsk });
      void Promise.resolve(action()).then((said) => {
        if (said === undefined) return;
        if (!said.ok) return setTracked(endedAs(sent.token, said.reason));
        const { askId } = said;
        if (askId === undefined) return;
        setTracked((tracked) =>
          tracked.pending?.token === sent.token
            ? { ...tracked, pending: { ...tracked.pending, askId } }
            : tracked,
        );
      });
      return true;
    },
    actionOf: (variantId) => {
      const isBusy = pending?.target === variantId && (pending.kind === "use" || pending.kind === "undo");
      if (isBusy) return { kind: "busy", action: pending.kind };
      const isOwn = failure?.target === variantId && (failure.kind === "use" || failure.kind === "undo");
      return isOwn ? { kind: "failed", reason: failure.reason } : { kind: "idle" };
    },
    askFailure: failure?.kind === "ask" && failure.reason !== snapshot.error ? failure.reason : null,
    sentAsk,
  };
}

/** Ends the action sent as `token` as failed, unless it already ended and another took its place. */
const endedAs =
  (token: symbol, reason: string) =>
  (tracked: Tracked): Tracked => {
    const current = tracked.pending;
    if (current?.token !== token) return tracked;
    return { ...tracked, pending: null, failure: { kind: current.kind, target: current.target, reason } };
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

/** The ask an action started, now that it shows: the one the source said, or else the newest from its variant. */
function startedAsk({ kind, target, since, askId }: Pending, snapshot: VariantsSnapshot): string | undefined {
  if (kind !== "ask") return undefined;
  return askId ?? newEmptyAsk(since, snapshot) ?? snapshot.asks.findLast((ask) => ask.from === target)?.id;
}

/** The ask that made nothing since, which may never have shown as running. */
const newEmptyAsk = (since: VariantsSnapshot, { emptyAsk }: VariantsSnapshot) =>
  emptyAsk === null || emptyAsk.ask.id === since.emptyAsk?.ask.id ? undefined : emptyAsk.ask.id;

function isDone({ kind, target, since, askId }: Pending, snapshot: VariantsSnapshot): boolean {
  switch (kind) {
    case "ask":
      return askId === undefined
        ? snapshot.asks.length > since.asks.length || newEmptyAsk(since, snapshot) !== undefined
        : [...snapshot.asks, snapshot.emptyAsk?.ask].some((ask) => ask?.id === askId);
    case "use":
      return snapshot.used?.variant === target;
    case "undo":
      return snapshot.used?.variant !== target;
    case "stop":
      return snapshot.asks.find((ask) => ask.id === target)?.seconds !== null;
  }
}
