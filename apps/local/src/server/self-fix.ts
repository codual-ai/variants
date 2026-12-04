import type { SelfFix } from "../api.js";
import { classifyFailure } from "./preview-failure.js";
import type { VariantView } from "./store.js";

/** How many runs, at most, the agent gets to fix one design that crashes when it opens. */
const MAX_FIX_RUNS = 2;

/** Whether the design's last preview failed because it crashed the app as it opened. */
const hasCrashed = (view: VariantView) =>
  view.previewFailed && classifyFailure(view.previewReason ?? "").kind === "crash";

/** The crash in the app's words, when the design's last preview crashed. */
export const crashOf = (view: VariantView | undefined) =>
  view !== undefined && hasCrashed(view) ? (view.previewReason ?? undefined) : undefined;

/**
 * Whether a design's crash starts a fix run by itself: its first crash, when it never had a preview, then the next
 * while the crash's own runs have tries left. A design that previewed before only stopped working, so it waits for
 * Fix it, as does one Fix it was pressed for.
 */
export function fixesByItself(view: VariantView): boolean {
  if (!hasCrashed(view)) return false;
  const { fixRuns } = view;
  if (fixRuns === null) return view.image === null;
  return fixRuns.startedBy === "crash" && fixRuns.count < MAX_FIX_RUNS;
}

/** Whether Fix it may start a run now: the design crashed and nothing is fixing it. Each press is one run. */
export const canFixIt = (view: VariantView, isFixing: boolean) => !isFixing && hasCrashed(view);

/** Where the agent is with a design, for the page; `fixing` is the crash a run is fixing now, if one is. */
export function selfFixOf(view: VariantView, fixing: string | undefined): SelfFix | undefined {
  if (fixing !== undefined) return { kind: "fixing", crash: fixing };
  const tries = view.fixRuns?.count ?? 0;
  if (hasCrashed(view)) return tries >= MAX_FIX_RUNS ? { kind: "gaveUp" } : { kind: "stoppedWorking" };
  if (tries > 0 && view.image !== null) return { kind: "fixed", tries };
  return undefined;
}
