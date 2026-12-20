import type { ReactNode } from "react";
import { type ChoiceProps, Regions } from "../stage/regions.js";
import { SectionsPopover } from "../top-bar/ask-tools.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

interface DesignSelectorProps {
  readonly model: WorkspaceModel;
}

/**
 * The Selector over the picture of the design on the phone, which it fills: while `model.selector.isSelecting`, a click
 * picks a section and a drag an area, for the next ask to change. Nothing until there's a picture.
 */
export function DesignSelector({ model }: DesignSelectorProps) {
  const { view, selector } = model;
  // While a round that starts elsewhere is edited, the ask isn't about the design on the phone.
  if (!view?.isFromShown || view.screen?.image == null) return null;
  return (
    <Regions
      screen={view.screen}
      src={view.screen.image.src}
      isSelecting={selector.isSelecting}
      selection={view.part}
      onSelect={(next) => {
        selector.choose(view.from.id, next);
        model.focusComposer();
      }}
      onDraw={(frame) => {
        selector.draw(view.from.id, view.screenId, frame);
        model.focusComposer();
      }}
    />
  );
}

/**
 * Around a host's own button for the Selector: while selecting, lists beside it the sections only the code locates,
 * which can't be clicked on the picture.
 */
export function SelectorSections({
  model,
  children,
}: DesignSelectorProps & { readonly children: ReactNode }) {
  const { view, selector } = model;
  if (view === null) return children;
  return (
    <SectionsPopover
      isSelecting={selector.isSelecting}
      onSelectingChange={selector.setSelecting}
      sections={sectionsOf(model, view)}
    >
      <span className="inline-flex">{children}</span>
    </SectionsPopover>
  );
}

/** The sections of what the next ask grows from, and how one is picked. */
export function sectionsOf(model: WorkspaceModel, { from, regions, screenId }: ShownView): ChoiceProps {
  return {
    regions,
    onChoose: ({ id }) => {
      model.selector.choose(from.id, { kind: "part", screen: screenId, part: id });
      model.focusComposer();
    },
  };
}
