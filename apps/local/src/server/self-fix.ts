import type { SelfFix } from "../api.js";
import { classifyFailure, errorWords, isCodesFault, isCrash } from "./preview-failure.js";
import type { VariantView } from "./store.js";

/** How many runs, at most, start by themselves to fix one design that crashes when it opens. */
const MAX_FIX_RUNS = 2;

/** Whether the design's last preview failed because it crashed the app as it opened. */
const hasCrashed = (view: VariantView) =>
  view.previewFailed && classifyFailure(view.previewReason ?? "").kind === "crash";

/** The crash in the app's words, when the design's last preview crashed. */
export const crashOf = (view: VariantView | undefined) =>
  view !== undefined && hasCrashed(view) ? (view.previewReason ?? undefined) : undefined;

/** Whether the design's last preview failed because of its own code: it crashed, or it doesn't build. */
export const isBroken = (view: VariantView) => view.previewFailed && isCodesFault(view.previewReason ?? "");

/**
 * Why the design's last preview failed, in the tool's own words, for the page: a crash's line alone, since all that was
 * read of it is only for the agent; a compiler's errors in full.
 */
export function errorOf({ previewReason, crashDetail }: VariantView): string {
  const line = previewReason ?? "";
  return errorWords(isCrash(line) ? line : (crashDetail ?? line));
}

/**
 * Whether a design's crash starts a fix run by itself: only while it has never opened, its first crash, then the next
 * while the crash's own runs have tries left. A design that opened before, a fixed one too, only stopped working, so
 * it waits for Fix it, as does one Fix it was pressed for.
 */
export function fixesByItself(view: VariantView): boolean {
  if (!hasCrashed(view) || view.image !== null) return false;
  const { fixRuns } = view;
  return fixRuns === null || (fixRuns.startedBy === "crash" && fixRuns.count < MAX_FIX_RUNS);
}

/** Whether Fix it may start a run now: the design is broken and nothing is fixing it. Each press is one run. */
export const canFixIt = (view: VariantView, isFixing: boolean) => !isFixing && isBroken(view);

type UnfixedCopy = Extract<SelfFix, { kind: "fixed" }>["unfixedCopy"];

/**
 * Where the agent is with a design, for the page; `fixing` is the error a run is fixing now, if one is. A fixed design
 * says where its code from before the fix is still kept, as `unfixedCopy`.
 */
export function selfFixOf(
  view: VariantView,
  fixing: string | undefined,
  unfixedCopy: UnfixedCopy,
): SelfFix | undefined {
  if (fixing !== undefined) return { kind: "fixing", error: fixing };
  const tries = view.fixRuns?.count ?? 0;
  if (hasCrashed(view)) return tries >= MAX_FIX_RUNS ? { kind: "gaveUp" } : { kind: "stoppedWorking" };
  // One that doesn't build only waits for Fix it, until a run has tried and changed nothing.
  if (isBroken(view)) return tries > 0 && view.fixCommit === null ? { kind: "gaveUp" } : undefined;
  if (view.fixCommit === null || view.image === null) return undefined;
  return unfixedCopy === undefined ? { kind: "fixed", tries } : { kind: "fixed", tries, unfixedCopy };
}
