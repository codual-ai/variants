import type { Selection, Variant } from "@codual/variants-core/browser";
import { useEffect } from "react";
import { type ComparedDesign, CompareStage } from "../stage/compare-stage.js";
import { Stage, shownName } from "../stage/stage.js";
import { VariantBar } from "../stage/variant-bar.js";
import type { Rect } from "../types.js";
import { barSubjectOf, starOf } from "./bar-subject.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

const NO_OTHER_DESIGN = "There’s no other design yet.";

interface CanvasProps {
  readonly model: WorkspaceModel;
  readonly view: ShownView;
}

/** The canvas: the variant on the big phone, or two designs compared. */
export function Canvas({ model, view }: CanvasProps) {
  const { state } = model.compare;
  useFocusBack(model);
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {compareWords(model, view)}
      </p>
      {state.kind === "comparing" ? (
        <ComparedCanvas model={model} view={view} second={state.second} />
      ) : (
        <PhoneCanvas model={model} view={view} />
      )}
    </>
  );
}

/** The variant on the big phone, where the Selector picks a part or drags out an area. */
function PhoneCanvas({ model, view }: CanvasProps) {
  const { selector, compare } = model;
  const { from } = view;
  const isChoosing = compare.state.kind === "choosing";
  return (
    <Stage
      bar={
        <VariantBar
          subject={barSubjectOf(model, view)}
          compare={{
            isChoosing,
            // Once on, it can always be pressed to leave, even with every other design gone.
            off: compare.canStart || isChoosing ? null : NO_OTHER_DESIGN,
            onToggle: isChoosing ? compare.leave : compare.start,
            ref: compare.button,
          }}
        />
      }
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

/** The design on the phone beside the one clicked; keeping the second puts it on the phone, which ends Compare. */
function ComparedCanvas({ model, view, second }: CanvasProps & { readonly second: Variant }) {
  const { compare, preview, snapshot } = model;
  const design = (variant: Variant, onKeep: () => void): ComparedDesign => ({
    variant,
    name: shownName(variant, snapshot.details[variant.id]),
    details: snapshot.details[variant.id],
    star: starOf(model, variant),
    onKeep,
  });
  return (
    <CompareStage
      designs={[
        design(view.shown, compare.leave),
        design(second, () => {
          preview(second.id);
          compare.leave();
        }),
      ]}
      platform={view.platform}
      onDone={compare.leave}
    />
  );
}

/** What Compare is doing, for screen readers; nothing while it's off. */
function compareWords({ compare: { state }, snapshot }: WorkspaceModel, { shown }: ShownView): string {
  const nameOf = (variant: Variant) => shownName(variant, snapshot.details[variant.id]);
  switch (state.kind) {
    case "off":
      return "";
    case "choosing":
      return `Click another design to compare with ${nameOf(shown)}`;
    case "comparing":
      return `Comparing ${nameOf(shown)} and ${nameOf(state.second)}`;
  }
}

/** Once someone closes Compare, its button takes the keyboard back, unless they're typing. */
function useFocusBack({ compare: { wasLeft, button, settle } }: WorkspaceModel) {
  useEffect(() => {
    if (!wasLeft) return;
    if (document.activeElement?.matches("input, textarea") !== true) button.current?.focus();
    settle();
  }, [wasLeft, button, settle]);
}
