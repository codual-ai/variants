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
  /** What Details shows for the variant's Apply to code or Undo: working, why it failed, or nothing. */
  readonly actionOf: (variantId: string) => VariantAction;
  /** Why the last ask failed, when no snapshot says so; `null` otherwise. */
  readonly askFailure: string | null;
}

/**
 * The one action sent from the page and not yet seen in a snapshot: an ask, Apply to code, Undo or Stop. A failed one
 * keeps its reason until the next action.
 */
export function usePendingAction(snapshot: VariantsSnapshot): PendingAction {
  const [pending, setPending] = useState<Pending | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Ends the action sent as `token` as failed, unless another took its place. */
  const fail = (token: symbol, kind: PendingKind, target: string, reason: string) => {
    setPending((current) => (current?.token === token ? null : current));
    setFailure({ kind, target, reason });
  };
  const outcome = pending === null ? "waiting" : outcomeOf(pending, snapshot);
  // Once the error showing when it was sent is cleared, the same words again are this action's own failure.
  const isErrorCleared = pending !== null && pending.since.error !== null && snapshot.error === null;
  if (pending !== null && outcome === "waiting" && isErrorCleared)
    setPending({ ...pending, since: snapshot });
  if (pending !== null && outcome !== "waiting") {
    setPending(null);
    if (outcome !== "done")
      setFailure({ kind: pending.kind, target: pending.target, reason: outcome.failed });
  }
  const { token, kind, target } = pending ?? {};
  useEffect(() => {
    if (token === undefined || kind === undefined || target === undefined) return;
    // Its time is up: it ends as failed, and the cleanup stops this once the action showed.
    const timer = setTimeout(() => {
      setPending(null);
      setFailure({ kind, target, reason: NO_ANSWER });
    }, PENDING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [token, kind, target]);
  return {
    isWaiting: pending !== null,
    isWaitingFor: (kind, target) =>
      pending?.kind === kind && (target === undefined || pending.target === target),
    run: (kind, target, action) => {
      if (pending !== null) return false;
      const sent: Pending = { kind, target, since: snapshot, token: Symbol(kind) };
      setFailure(null);
      setPending(sent);
      void Promise.resolve(action()).then((said) => {
        if (said === undefined) return;
        if (!said.ok) return fail(sent.token, kind, target, said.reason);
        const { askId } = said;
        if (askId !== undefined)
          setPending((current) => (current?.token === sent.token ? { ...current, askId } : current));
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
  };
}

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

function isDone({ kind, target, since, askId }: Pending, snapshot: VariantsSnapshot): boolean {
  switch (kind) {
    case "ask":
      return askId === undefined
        ? snapshot.asks.length > since.asks.length
        : snapshot.asks.some((ask) => ask.id === askId);
    case "use":
      return snapshot.used?.variant === target;
    case "undo":
      return snapshot.used?.variant !== target;
    case "stop":
      return snapshot.asks.find((ask) => ask.id === target)?.seconds !== null;
  }
}
