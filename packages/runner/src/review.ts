import type { CodeSpan, ScreenFacts } from "@codual/variants-fingerprint";
import { addedAccessibility } from "./accessibility.js";
import { variantProblems } from "./checks.js";
import type { DraftState } from "./drafts.js";
import { variantDrift } from "./drift.js";
import { type AppFacts, screenCode } from "./facts.js";
import { git } from "./git.js";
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
  const parents = await parentTexts(request.repo, baseCommit, changes.files);
  try {
    const variant = await app.withChanges(changes.files);
    const candidate = variant.screenFacts(selection);
    const isRefine = request.mode === "refine";
    const reasons = [
      ...variantProblems({ keep, base, candidate, earlier, part, isRefine }),
      ...variantDrift(app, variant, selection, changes.files, keep),
      ...addedAccessibility(candidate.tokens.framework, parents, changes.files),
    ];
    return reasons.length > 0 ? { ok: false, reasons } : { ok: true, files: changes.files, facts: candidate };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reasons: [`Codual couldn't read the variant's screen: ${message}`] };
  }
}

/** The base's text of each changed file; empty for one it doesn't have, which is new. */
export async function parentTexts(repo: string, baseCommit: string, changes: FileChanges) {
  const files = [...changes.keys()];
  const listed = await git(repo, ["ls-tree", "-r", "--name-only", "-z", baseCommit, "--", ...files]);
  const inBase = new Set(listed.split("\0"));
  const texts = await Promise.all(
    files.map((file) => (inBase.has(file) ? git(repo, ["show", `${baseCommit}:${file}`]) : "")),
  );
  return new Map(files.map((file, index) => [file, texts[index] ?? ""]));
}

/** How many more times the draft can be submitted after this rejection; at 0 it is rejected for good. */
export const retriesLeft = (draft: DraftState) => MAX_RETRIES + 1 - draft.attempts + (draft.looks ?? 0);
