import type { Selection } from "@codual/variants-core/browser";
import { Stage } from "../stage/stage.js";
import { VariantBar } from "../stage/variant-bar.js";
import type { Rect } from "../types.js";
import { barSubjectOf } from "./bar-subject.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** The canvas: the variant on the big phone, where the Selector picks a part or drags out an area. */
export function Canvas({ model, view }: { readonly model: WorkspaceModel; readonly view: ShownView }) {
  const { selector } = model;
  const { from } = view;
  return (
    <Stage
      bar={<VariantBar subject={barSubjectOf(model, view)} />}
      variant={view.shown}
      details={view.shownDetails}
      platform={view.platform}
      isSelecting={selector.isSelecting}
      selection={view.isFromShown ? view.part : null}
      onSelect={(next: Selection | null) => {
        selector.choose(from.id, next);
        model.focusComposer();
      }}
      onDraw={(frame: Rect) => {
        selector.draw(from.id, view.screenId, frame);
        model.focusComposer();
      }}
    />
  );
}
