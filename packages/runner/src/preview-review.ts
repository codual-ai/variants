import type { Hierarchy } from "@codual/variants-core";
import type { SubmitResult, VariantPreview } from "./run-schema.js";
import type { FileChanges } from "./worktree-changes.js";

/** Under the agents' own limit on one tool call, which is about a minute. */
export const PREVIEW_BUDGET_MS = 40_000;
/** Larger pictures are refused by some agents' tools. */
const MAX_PNG_BYTES = 3_500_000;

const CHECKLIST = [
  "Nothing sits under the status bar, the Dynamic Island or the home indicator.",
  "Nothing overlaps, and no text is clipped.",
  "Every tap target is at least 44pt (48dp on Android).",
  "There is one clear main action.",
  "The screen follows the hierarchy you planned.",
];

const NEXT =
  "Check the preview against the checklist, fix anything wrong in the same folder, then submit it again. " +
  "The next submit has no preview.";

export const PREVIEW_UNAVAILABLE = "No preview was available, so it wasn't reviewed.";
export const PREVIEW_RENDERING = "Your preview is still rendering. Submit again in a moment to see it.";

/** How many submits in a row may wait on one preview (about 2 minutes) before the variant is accepted without it. */
export const MAX_PREVIEW_WAITS = 3;
export const LATE = Symbol("late");

/** What `drawing` settles with, or LATE when it isn't done within one tool call's budget; it goes on drawing. */
export async function within<T>(drawing: Promise<T>): Promise<T | typeof LATE> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(resolve, PREVIEW_BUDGET_MS, LATE);
  });
  try {
    return await Promise.race([drawing, late]);
  } finally {
    clearTimeout(timer);
  }
}

export const sameFiles = (left: FileChanges, right: FileChanges) =>
  left.size === right.size && [...left].every(([rel, text]) => right.get(rel) === text);

/** What the agent gets back on its first submit that passes: the preview and what to check in it. */
export function previewReview(preview: VariantPreview, hierarchy: Hierarchy): SubmitResult {
  const review = { checklist: CHECKLIST, hierarchy, next: NEXT };
  if ("error" in preview) return { accepted: false, review: { ...review, error: preview.error } };
  if (preview.png.byteLength > MAX_PNG_BYTES)
    return { accepted: false, review: { ...review, error: "The preview is too large to show." } };
  return { accepted: false, review, png: preview.png };
}
