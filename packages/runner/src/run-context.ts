import path from "node:path";
import type { Tree, Variant } from "@codual/variants-core";
import type { DraftState } from "./drafts.js";
import { type AppFacts, screenCode } from "./facts.js";
import { MAX_RETRIES, type RunRequest, type VariantNumber } from "./run-schema.js";

interface ContextInput {
  request: RunRequest;
  app: AppFacts;
  tree: Tree;
  drafts: readonly DraftState[];
  parent: Variant;
  examples: readonly string[];
}

/**
 * What the agent needs to draft: the ask, the selection, its name and its files, the app's tokens, Keep, each
 * variant's folder, the concept of the variant it starts from, and any reference examples for the screen.
 */
export function runContext({ request, app, tree, drafts, parent, examples }: ContextInput) {
  const { ask, selection, screenName = null, keep, platform, mode, count } = request;
  const files = screenCode(app, selection);
  return {
    ask,
    selection,
    // What the user calls the selected screen, to tell whether the ask is about it; null when the page didn't say.
    screenName,
    keep,
    platform,
    mode,
    count,
    files,
    related: app.filesFor(selection).filter((file) => !files.includes(file.file)),
    tokens: app.tokens(selection),
    maxRetries: MAX_RETRIES,
    earlierLabels: earlierOf(tree, drafts, "label"),
    earlierConcepts: earlierOf(tree, drafts, "concept"),
    startsFrom: startsFrom(parent),
    examples,
    // Images reach the agent as pictures after the context, by these numbers.
    references: (request.references ?? []).map((reference, index) =>
      reference.kind === "link"
        ? { number: index + 1, url: reference.url }
        : {
            number: index + 1,
            image: true,
            ...(reference.source !== undefined && { source: reference.source }),
          },
    ),
    variants: drafts.map((draft) => ({
      number: draft.number,
      folder: path.basename(draft.worktree.dir),
      label: draft.direction?.label ?? null,
      state: draft.state,
    })),
  };
}

/** The drafts a plan is for: every variant until the first submit, then the one replacement it names. */
export function draftsToPlan(
  drafts: readonly DraftState[],
  variant: VariantNumber | undefined,
): readonly DraftState[] {
  if (drafts.every((draft) => draft.attempts === 0)) {
    if (variant === undefined) return drafts;
    throw new Error("Plan every variant at once; name a variant only to plan its replacement.");
  }
  const draft = drafts.find((each) => each.number === variant && each.direction === undefined);
  if (draft !== undefined) return [draft];
  throw new Error("The variants are being submitted, so plan only a replacement that isn't planned yet.");
}

/** The labels or concepts of the screen's variants from earlier runs; a tree holds one screen's variants. */
export function earlierOf(tree: Tree, drafts: readonly DraftState[], field: "label" | "concept"): string[] {
  return tree.variants.flatMap((variant) => {
    const value = variant[field];
    return value === undefined || drafts.some((draft) => draft.id === variant.id) ? [] : [value];
  });
}

/** The variant a run starts from, with its concept, bet and hierarchy when an agent planned it. */
function startsFrom({ id, label, concept, summary, hierarchy }: Variant) {
  return {
    id,
    label: label ?? null,
    concept: concept ?? null,
    bet: summary ?? null,
    hierarchy: hierarchy ?? null,
  };
}
