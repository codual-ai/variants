import type { ScreenFacts } from "@variance/fingerprint";
import type { VariantNumber } from "./run-schema.js";
import { deleteBranch, removeWorktree, type Worktree } from "./worktrees.js";

/** What the run knows about one variant while the agent drafts it. */
export interface DraftState {
  number: VariantNumber;
  id: string;
  branch: string;
  worktree: Worktree;
  attempts: number;
  state: "drafting" | "accepted" | "rejected" | "failed";
  label?: string;
  facts?: ScreenFacts;
}

export const worktreeFolder = (number: VariantNumber) => `variant-${number}`;

export const branchOf = (runId: string, number: VariantNumber) => `variance/${runId}/${number}`;

/** Variant `number` of run `runId`, in its worktree. */
export function draftState(runId: string, number: VariantNumber, worktree: Worktree): DraftState {
  return {
    number,
    id: `${runId}/${number}`,
    branch: branchOf(runId, number),
    worktree,
    attempts: 0,
    state: "drafting",
  };
}

/**
 * Removes each draft's worktree, and its branch unless the variant was accepted. It goes on past a failure and
 * then throws one error listing every failure.
 */
export async function removeDrafts(repo: string, drafts: readonly DraftState[]) {
  const errors: unknown[] = [];
  for (const draft of drafts) {
    await removeWorktree(repo, draft.worktree).catch((error: unknown) => errors.push(error));
    if (draft.state !== "accepted")
      await deleteBranch(repo, draft.branch).catch((error: unknown) => errors.push(error));
  }
  throwAll(errors, "Some of the run's worktrees or branches couldn't be removed.");
}

/** Throws one error carrying every error in `errors`, or nothing when there are none. */
export function throwAll(errors: readonly unknown[], summary: string) {
  if (errors.length === 0) return;
  const details = errors.map((error) => (error instanceof Error ? error.message : String(error)));
  throw new AggregateError(errors, `${summary} ${details.join(" ")}`);
}
