/** Walks Create pull request through its steps for one variant: plan, ask the user, then create. */

import { useState } from "react";
import type {
  CreatePullRequestOptions,
  PlanOutcome,
  PullRequestPlan,
  VariantsSnapshot,
  VariantsSource,
} from "../types.js";
import type { DesignActions } from "./design-actions.js";

/** Where the flow is. A step past idle belongs to the variant it was started for, and to no other. */
export type PullRequestStep =
  | { readonly kind: "idle" }
  | { readonly kind: "planning"; readonly variant: string }
  | { readonly kind: "asking"; readonly variant: string; readonly plan: PullRequestPlan };

export interface PullRequestFlow {
  /** The step for `variantId`: idle for every variant but the one the flow was started for. */
  readonly stepFor: (variantId: string) => PullRequestStep;
  /** Create pull request was pressed: asks the user first, or creates at once when told not to ask. */
  readonly start: (variantId: string) => void;
  /** The user said to go ahead. The question stays up if the request can't be sent yet. */
  readonly confirm: (asksBeforePullRequest: boolean) => void;
  readonly cancel: () => void;
}

interface FlowInput {
  readonly source: VariantsSource;
  readonly snapshot: VariantsSnapshot;
  readonly designActions: DesignActions;
  /** The variant on the phone; a flow started for another one is over. */
  readonly shownId: string | undefined;
}

/** How long working out what would be pushed may take before the user is told it failed. */
export const PLAN_DEADLINE_MS = 15_000;
export const PLAN_FAILED = "Codual couldn't work out what would be pushed. Try again.";

/** What would be pushed, as the source says, or that it couldn't say in time or at all. */
function readPlan(source: VariantsSource, variant: string): Promise<PlanOutcome> {
  const failed: PlanOutcome = { ok: false, reason: PLAN_FAILED };
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<PlanOutcome>((resolve) => {
    deadline = setTimeout(() => resolve(failed), PLAN_DEADLINE_MS);
  });
  const asked = Promise.resolve(source.planPullRequest?.(variant)).then(
    (planned) => planned ?? failed,
    () => failed,
  );
  return Promise.race([asked, late]).finally(() => clearTimeout(deadline));
}

export function usePullRequestFlow({ source, snapshot, designActions, shownId }: FlowInput): PullRequestFlow {
  const [step, setStep] = useState<PullRequestStep>({ kind: "idle" });
  const reset = () => setStep({ kind: "idle" });
  if (step.kind !== "idle") {
    // The phone moved to another variant under the question: nothing is pushed for a design the user isn't looking at.
    const isElsewhere = step.variant !== shownId;
    // Another window opened the pull request meanwhile: there is nothing left to ask.
    const isOpened = step.variant in snapshot.pullRequests;
    if (isElsewhere || isOpened) reset();
  }
  const create = (variant: string, options: CreatePullRequestOptions) =>
    designActions.run("pull-request", variant, () => source.createPullRequest?.(variant, options));
  const plan = async (variant: string) => {
    const planned = await readPlan(source, variant);
    setStep((now) => {
      const isStillPlanning = now.kind === "planning" && now.variant === variant;
      if (!isStillPlanning) return now;
      return planned.ok ? { kind: "asking", variant, plan: planned.plan } : { kind: "idle" };
    });
    if (!planned.ok) designActions.note(variant, planned.reason);
  };
  return {
    stepFor: (variantId) => (step.kind !== "idle" && step.variant === variantId ? step : { kind: "idle" }),
    start: (variantId) => {
      if (step.kind !== "idle") return;
      // A source that can't say what would be pushed has nothing to ask about.
      const asksFirst = snapshot.project.asksBeforePullRequest && source.planPullRequest !== undefined;
      if (!asksFirst) {
        create(variantId, {});
        return;
      }
      setStep({ kind: "planning", variant: variantId });
      void plan(variantId);
    },
    confirm: (asksBeforePullRequest) => {
      if (step.kind !== "asking") return;
      const { branch, base } = step.plan;
      const isSent = create(step.variant, { asksBeforePullRequest, branch, base });
      if (isSent) reset();
    },
    cancel: reset,
  };
}
