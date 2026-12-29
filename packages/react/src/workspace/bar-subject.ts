import type { Variant } from "@codual/variants-core/browser";
import { queueFull } from "../shown-asks.js";
import { sayFixed } from "../stage/preview-placeholder.js";
import type { BarSubject } from "../stage/variant-bar.js";
import type { StarProps } from "../ui/star-button.js";
import { canPreview, previewStatus } from "../variant-state.js";
import { buildFixButton, buildMainButton } from "./main-button.js";
import { type ShownView, STILL_DRAFTING } from "./shown-view.js";
import { roundmatesOf } from "./siblings.js";
import { renamingOf } from "./use-naming.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** A design's star; `null` on your current screen, while it's drafting, or when the source can't star. */
export function starOf({ stars, snapshot }: WorkspaceModel, variant: Variant): StarProps | null {
  if (stars === null || variant.parent === null || !canPreview(variant)) return null;
  const name = snapshot.details[variant.id]?.name ?? variant.id;
  return { name, isStarred: stars.starred.has(variant.id), onToggle: () => stars.toggle(variant.id, name) };
}

/** What the bar above the phone shows and does, wired to the workspace. */
export function barSubjectOf(model: WorkspaceModel, view: ShownView): BarSubject {
  const { source, snapshot, asks, pending, naming } = model;
  const { details } = snapshot;
  const { shown, shownDetails, platform } = view;
  const status = previewStatus(shown, shownDetails, platform);
  const retryPreview = source.retryPreview?.bind(source);
  const onLoadAgain =
    status.kind === "failed" && status.canLoadAgain && retryPreview
      ? () => retryPreview(shown.id)
      : undefined;
  // Only SwiftUI screens are drawn inside the user's app.
  const onRebuildApp = platform === "ios" ? source.rebuildApp?.bind(source) : undefined;
  if (shown.parent === null) return { kind: "current", status, onLoadAgain, onRebuildApp };
  const nameOf = (id: string) => details[id]?.name ?? id;
  const progress = model.designActions.progressOf(shown.id);
  const main = buildMainButton(model, shown.id, status);
  const round = roundmatesOf(asks, snapshot.tree, shown.id);
  const selfFix = shownDetails?.selfFix;
  return {
    kind: "variant",
    variant: shown,
    name: shownDetails?.name,
    why: shownDetails?.summary ?? "",
    fixedNote: selfFix?.kind === "fixed" ? sayFixed(selfFix) : undefined,
    renaming: renamingOf(naming, snapshot, shown.id),
    star: starOf(model, shown),
    status,
    main,
    // A request that seemed to fail, then showed its pull request after all, has nothing left to say.
    failure: progress.kind === "failed" && main.kind !== "view" ? progress.reason : undefined,
    diffUrl: source.diffUrl?.(shown.id),
    redo: {
      off: canPreview(shown) ? queueFull(asks) : STILL_DRAFTING,
      isWaiting: pending.isWaiting,
      onRedo: () =>
        void pending.run("oneClickAsk", shown.id, () => source.ask({ mode: "redo", from: shown.id })),
    },
    onLoadAgain,
    onRebuildApp,
    fix: buildFixButton(model, shown.id, status),
    place: round.length > 1 ? `${nameOf(shown.id)}, ${round.indexOf(shown.id) + 1} of ${round.length}` : "",
  };
}
