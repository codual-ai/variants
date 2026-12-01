import type { BarSubject } from "../stage/variant-bar.js";
import type { ActionOutcome } from "../types.js";
import { previewStatus } from "../variant-state.js";
import type { ShownView } from "./shown-view.js";
import { roundmatesOf } from "./siblings.js";
import { renamingOf } from "./use-naming.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** What the bar above the phone shows and does, wired to the workspace. */
export function barSubjectOf(model: WorkspaceModel, view: ShownView): BarSubject {
  const { source, snapshot, asks, pending, naming } = model;
  const { details, used } = snapshot;
  const { shown, shownDetails, platform, isShownBase } = view;
  const retryPreview = source.retryPreview?.bind(source);
  const onRetryPreview = retryPreview && (() => retryPreview(shown.id));
  const onContinue = () => source.pick(shown.id);
  const status = previewStatus(shown, shownDetails, platform);
  if (shown.parent === null)
    return { kind: "current", status, onRetryPreview, onContinue: isShownBase ? undefined : onContinue };
  const nameOf = (id: string) => details[id]?.name ?? id;
  const round = roundmatesOf(asks, snapshot.tree, shown.id);
  const undoUse = source.undoUse?.bind(source);
  const act = (kind: "use" | "undo", run: (variantId: string) => Promise<ActionOutcome> | undefined) =>
    pending.run(kind, shown.id, () => run(shown.id));
  return {
    kind: "variant",
    variant: shown,
    name: shownDetails?.name,
    why: shownDetails?.summary ?? "",
    renaming: renamingOf(naming, snapshot, shown.id),
    nameOf,
    status,
    used,
    action: pending.actionOf(shown.id),
    diffUrl: source.diffUrl?.(shown.id),
    isBase: isShownBase,
    onContinue,
    onUse: () => act("use", (id) => source.use(id)),
    onUndo: undoUse && (() => act("undo", undoUse)),
    onRetryPreview,
    place: round.length > 1 ? `${nameOf(shown.id)}, ${round.indexOf(shown.id) + 1} of ${round.length}` : "",
  };
}
