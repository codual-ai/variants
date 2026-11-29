import { useState } from "react";
import type { VariantAction } from "../asks/variant-actions.js";
import type { VariantsSnapshot } from "../types.js";

export type PendingKind = "ask" | "use" | "undo" | "stop";

/** An action sent from the page, until a snapshot after it shows how it went. */
interface Pending {
  readonly kind: PendingKind;
  /** The variant it acts on, or the ask it stops. */
  readonly target: string;
  /** The snapshot when it was sent; a newer one can say how it went. */
  readonly since: VariantsSnapshot;
}

interface VariantFailure {
  readonly variant: string;
  readonly reason: string;
}

export interface PendingAction {
  /** Whether an action is waiting to show, so no second one starts. */
  readonly isWaiting: boolean;
  readonly isWaitingFor: (kind: PendingKind, target?: string) => boolean;
  /** Starts tracking an action; false, and nothing tracked, while another is waiting. */
  readonly start: (kind: PendingKind, target: string) => boolean;
  /** What Details shows for the variant's Apply to code or Undo: working, why it failed, or nothing. */
  readonly actionOf: (variantId: string) => VariantAction;
}

/**
 * The one action sent from the page and not yet seen in a snapshot: an ask, Use this one, Undo or Stop. A Use or
 * Undo that fails keeps its reason for Details until the next action.
 */
export function usePendingAction(snapshot: VariantsSnapshot): PendingAction {
  const [pending, setPending] = useState<Pending | null>(null);
  const [failure, setFailure] = useState<VariantFailure | null>(null);
  const outcome = pending === null ? "waiting" : outcomeOf(pending, snapshot);
  // Once the error showing when it was sent is cleared, the same words again are this action's own failure.
  const isErrorCleared = pending !== null && pending.since.error !== null && snapshot.error === null;
  if (pending !== null && outcome === "waiting" && isErrorCleared)
    setPending({ ...pending, since: snapshot });
  if (pending !== null && outcome !== "waiting") {
    setPending(null);
    const isVariantAction = pending.kind === "use" || pending.kind === "undo";
    if (outcome !== "done" && isVariantAction)
      setFailure({ variant: pending.target, reason: outcome.failed });
  }
  return {
    isWaiting: pending !== null,
    isWaitingFor: (kind, target) =>
      pending?.kind === kind && (target === undefined || pending.target === target),
    start: (kind, target) => {
      if (pending !== null) return false;
      setFailure(null);
      setPending({ kind, target, since: snapshot });
      return true;
    },
    actionOf: (variantId) => {
      const isBusy = pending?.target === variantId && (pending.kind === "use" || pending.kind === "undo");
      if (isBusy) return { kind: "busy", action: pending.kind };
      if (failure !== null && failure.variant === variantId)
        return { kind: "failed", reason: failure.reason };
      return { kind: "idle" };
    },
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

function isDone({ kind, target, since }: Pending, snapshot: VariantsSnapshot): boolean {
  switch (kind) {
    case "ask":
      return snapshot.asks.length > since.asks.length;
    case "use":
      return snapshot.used?.variant === target;
    case "undo":
      return snapshot.used?.variant !== target;
    case "stop":
      return snapshot.asks.find((ask) => ask.id === target)?.seconds !== null;
  }
}
