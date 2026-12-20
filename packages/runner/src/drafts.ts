import { rm } from "node:fs/promises";
import { resolveInside } from "@codual/variants-core";
import type { ScreenFacts } from "@codual/variants-fingerprint";
import type { Direction } from "./plan.js";
import type { RunRequest, VariantNumber, VariantPreview } from "./run-schema.js";
import type { FileChanges } from "./worktree-changes.js";
import { addWorktree, deleteBranch, removeWorktree, type Worktree } from "./worktrees.js";

/** What the run knows about one variant while the agent drafts it. */
export interface DraftState {
  number: VariantNumber;
  id: string;
  branch: string;
  worktree: Worktree;
  attempts: number;
  state: "drafting" | "accepted" | "rejected" | "failed";
  /** The direction the agent planned for it, once it has. */
  direction?: Direction;
  /** What it changed and why, as its last submit said; its why once accepted. */
  note?: string | undefined;
  facts?: ScreenFacts;
  /** Set once its preview went back to the agent: its one look. */
  reviewed?: boolean;
  /** Submits answered with its preview or a wait for it, which aren't retries. */
  looks?: number;
  /** The preview being drawn of its latest checked files, and how many submits have waited on it. */
  drawing?: { files: FileChanges; preview: Promise<VariantPreview | undefined>; waits: number };
}

export const worktreeFolder = (number: VariantNumber) => `variant-${number}`;

export const branchOf = (runId: string, number: VariantNumber) => `variants/${runId}/${number}`;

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

/** What the agent hears about variant `number`, added in place of `rejected`. */
export function replacementOf(
  rejected: VariantNumber,
  number: VariantNumber,
  request: Pick<RunRequest, "mode" | "keep">,
) {
  const folder = worktreeFolder(number);
  const direction = replacementDirection(request);
  const next =
    `Variant ${rejected} is set aside. Codual added variant ${number} in its place: call plan_variants with ` +
    `variant ${number} and ${direction}, write it in ${folder}, then submit it.`;
  return { variant: number, folder, next };
}

/** The direction a replacement takes; with Concept fixed it keeps the concept, and a redo stays one. */
function replacementDirection({ mode, keep }: Pick<RunRequest, "mode" | "keep">): string {
  if (mode === "redo") return "one direction that redoes the same design another way";
  if (mode === "fix") return "one direction that fixes the same error";
  if (keep.concept) return "one direction that keeps the concept in a new design";
  return "one direction unlike every direction so far";
}

/** Where a run is: its repository, id, folder and base commit. */
export interface RunPlace {
  repo: string;
  id: string;
  dir: string;
  baseCommit: string;
}

/**
 * Adds variant `number` of the run: its branch and worktree from the base commit. Anything the agent wrote in the
 * folder before it existed is removed first.
 */
export async function addDraft(
  { repo, id: runId, dir: runDir, baseCommit }: RunPlace,
  number: VariantNumber,
) {
  const folder = resolveInside(runDir, worktreeFolder(number));
  await rm(folder, { recursive: true, force: true });
  return draftState(runId, number, await addWorktree(repo, folder, branchOf(runId, number), baseCommit));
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
