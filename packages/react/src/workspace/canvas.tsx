import type { Selection } from "@codual/variants-core/browser";
import { Stage } from "../stage/stage.js";
import type { Rect } from "../types.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** The canvas: the variant on the big phone, where the Selector picks a part or drags out an area. */
export function Canvas({ model, view }: { readonly model: WorkspaceModel; readonly view: ShownView }) {
  const { source, selector } = model;
  const { shown } = view;
  const retryPreview = source.retryPreview?.bind(source);
  return (
    <Stage
      onRetryPreview={retryPreview && (() => retryPreview(shown.id))}
      variant={shown}
      details={view.shownDetails}
      platform={view.platform}
      onPlatformChange={model.setPlatform}
      diffUrl={shown.parent === null ? undefined : source.diffUrl?.(shown.id)}
      isSelecting={selector.isSelecting}
      selection={selector.part}
      onSelect={(next: Selection | null) => {
        selector.choose(next);
        model.focusComposer();
      }}
      onDraw={(frame: Rect) => {
        selector.draw(view.screenId, frame);
        model.focusComposer();
      }}
    />
  );
}
