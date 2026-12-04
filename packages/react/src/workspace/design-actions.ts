import { useEffect, useState } from "react";
import type { ActionOutcome, VariantsSnapshot } from "../types.js";
import { NO_ANSWER } from "./pending-action.js";

/** What the main button above the phone sends for a design. */
export type DesignActionKind = "use" | "pull-request" | "fix";

/** How a design's last Save as branch or Create pull request is going: nothing to say, on its way, or refused. */
export type MainProgress =
  | { readonly kind: "idle" }
  | { readonly kind: "working" }
  | { readonly kind: "failed"; readonly reason: string };

/** A design's action, from when it was sent until a snapshot shows it; or why it failed, until the next one. */
type DesignAction =
  | {
      readonly kind: "working";
      readonly action: DesignActionKind;
      /** The snapshot when it was sent; a newer one can say how it went. */
      readonly since: VariantsSnapshot;
      /** This action, apart from any other, so a late answer to an earlier one changes nothing. */
      readonly token: symbol;
      readonly sentAt: number;
    }
  | { readonly kind: "failed"; readonly reason: string };

type Working = Extract<DesignAction, { kind: "working" }>;

type ByDesign = Readonly<Record<string, DesignAction>>;

/** How long a design's action may wait to show before it counts as failed, so its button never stays busy. */
const DESIGN_ACTION_TIMEOUT_MS = 60_000;

export interface DesignActions {
  /**
   * Sends a design's action and tracks it until a snapshot shows it, the source says it was refused, or it waited too
   * long; false, and nothing sent, while that design's last action is still on its way. Other designs aren't held up.
   */
  readonly run: (action: DesignActionKind, variantId: string, send: () => SentAction) => boolean;
  /** How the design's Save as branch or Create pull request is going, said above the phone. */
  readonly progressOf: (variantId: string) => MainProgress;
  /** Says why a design's action didn't go ahead, as if it had failed so. */
  readonly note: (variantId: string, reason: string) => void;
}

/** What an action returns: how it went once the source can say, or nothing when it says only in snapshots. */
type SentAction = Promise<ActionOutcome | undefined> | undefined;

function isShown(action: DesignActionKind, variantId: string, snapshot: VariantsSnapshot): boolean {
  if (action === "fix") return snapshot.details[variantId]?.selfFix?.kind === "fixing";
  return action === "use" ? variantId in snapshot.saved : variantId in snapshot.pullRequests;
}

/**
 * Each design's Save as branch or Create pull request, tracked on its own: one design's action on its way never holds
 * up another's. A failure stays with its design until that design's next action.
 */
export function useDesignActions(snapshot: VariantsSnapshot): DesignActions {
  const [byDesign, setByDesign] = useState<ByDesign>({});
  const next = settle(byDesign, snapshot);
  if (next !== byDesign) setByDesign(next);
  useEffect(() => {
    // Each action's time is up on its own, counted from when it was sent: it ends as failed, unless it showed first.
    const timers = Object.entries(byDesign).flatMap(([variantId, entry]) => {
      if (entry.kind !== "working") return [];
      const left = entry.sentAt + DESIGN_ACTION_TIMEOUT_MS - Date.now();
      return [setTimeout(() => setByDesign(endedAs(variantId, entry.token, NO_ANSWER)), Math.max(0, left))];
    });
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [byDesign]);
  return {
    run: (action, variantId, send) => {
      if (byDesign[variantId]?.kind === "working") return false;
      const sent: Working = {
        kind: "working",
        action,
        since: snapshot,
        token: Symbol(action),
        sentAt: Date.now(),
      };
      setByDesign((now) => ({ ...now, [variantId]: sent }));
      void Promise.resolve(send()).then((said) => {
        if (said !== undefined && !said.ok) setByDesign(endedAs(variantId, sent.token, said.reason));
      });
      return true;
    },
    progressOf: (variantId) => {
      const entry = byDesign[variantId];
      if (entry === undefined) return { kind: "idle" };
      return entry.kind === "working" ? { kind: "working" } : { kind: "failed", reason: entry.reason };
    },
    note: (variantId, reason) => setByDesign((now) => ({ ...now, [variantId]: { kind: "failed", reason } })),
  };
}

/**
 * The designs' actions after a new snapshot: each one it shows is over. A new error is a design's failure only while
 * that design's is the one action on its way, since otherwise it can't be told whose it is.
 */
function settle(byDesign: ByDesign, snapshot: VariantsSnapshot): ByDesign {
  const working = Object.entries(byDesign).filter(
    (entry): entry is [string, Working] => entry[1].kind === "working" && entry[1].since !== snapshot,
  );
  if (working.length === 0) return byDesign;
  const next: Record<string, DesignAction> = { ...byDesign };
  let changed = false;
  for (const [variantId, entry] of working) {
    if (isShown(entry.action, variantId, snapshot)) {
      delete next[variantId];
      changed = true;
    } else if (entry.since.error !== null && snapshot.error === null) {
      // Once the error showing when it was sent is cleared, the same words again are this action's own failure.
      next[variantId] = { ...entry, since: snapshot };
      changed = true;
    }
  }
  const stillWorking = Object.entries(next).filter(
    (entry): entry is [string, Working] => entry[1].kind === "working",
  );
  const only = stillWorking.length === 1 ? stillWorking[0] : undefined;
  const { error } = snapshot;
  if (only !== undefined && error !== null && error !== only[1].since.error) {
    next[only[0]] = { kind: "failed", reason: error };
    changed = true;
  }
  return changed ? next : byDesign;
}

/** Ends the design's action sent as `token` as failed, unless it already ended and another took its place. */
const endedAs =
  (variantId: string, token: symbol, reason: string) =>
  (byDesign: ByDesign): ByDesign => {
    const entry = byDesign[variantId];
    if (entry?.kind !== "working" || entry.token !== token) return byDesign;
    return { ...byDesign, [variantId]: { kind: "failed", reason } };
  };
