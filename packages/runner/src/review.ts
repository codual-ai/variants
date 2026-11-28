import type { CodeSpan, ScreenFacts } from "@codual/variants-fingerprint";
import { variantProblems } from "./checks.js";
import type { DraftState } from "./drafts.js";
import { type AppFacts, screenCode } from "./facts.js";
import { MAX_RETRIES, type RunRequest } from "./run-schema.js";
import { type FileChanges, readChanges } from "./worktree-changes.js";

export interface ReviewInput {
  draft: DraftState;
  request: RunRequest;
  app: AppFacts;
  base: ScreenFacts;
  part: CodeSpan | undefined;
  /** Variants already accepted in this run. */
  earlier: readonly { label: string; facts: ScreenFacts }[];
}

export type Review =
  | { ok: true; files: FileChanges; facts: ScreenFacts }
  | { ok: false; reasons: readonly string[] };

/**
 * Reviews what the agent wrote in the draft's worktree: the files it changed, then the facts they give against the
 * base, Keep, the selection and the earlier variants.
 */
export async function reviewDraft({
  draft,
  request,
  app,
  base,
  part,
  earlier,
}: ReviewInput): Promise<Review> {
  const { baseCommit, platform, selection, keep } = request;
  const changes = await readChanges(draft.worktree, {
    baseCommit,
    platform,
    screenFiles: screenCode(app, selection),
  });
  if (!changes.ok) return changes;
  try {
    const candidate = (await app.withChanges(changes.files)).screenFacts(selection);
    const isRefine = request.mode === "refine";
    const reasons = variantProblems({ keep, base, candidate, earlier, part, isRefine });
    return reasons.length > 0 ? { ok: false, reasons } : { ok: true, files: changes.files, facts: candidate };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reasons: [`Codual couldn't read the variant's screen: ${message}`] };
  }
}

/** How many more times the draft can be submitted after this rejection; at 0 it is rejected for good. */
export const retriesLeft = (draft: DraftState) => MAX_RETRIES + 1 - draft.attempts + (draft.looks ?? 0);
