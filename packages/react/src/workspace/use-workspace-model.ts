import type { Platform } from "@codual/variants-core/browser";
import { useEffect, useRef, useState } from "react";
import { useAskBox } from "../asks/use-ask-box.js";
import { useFinds } from "../finds/use-finds.js";
import { withoutSkipped } from "../shown-asks.js";
import type { Mode, VariantsSource } from "../types.js";
import { useVariantsSnapshot } from "../use-variants.js";
import { type Editing, sameKeep } from "./editing.js";
import { usePendingAction } from "./pending-action.js";
import { useRestoreDraft } from "./restore-draft.js";
import { shownView } from "./shown-view.js";
import { useNaming } from "./use-naming.js";
import { usePhone } from "./use-phone.js";
import { useSelection } from "./use-selection.js";

/**
 * Everything the workspace's parts share: the source and its snapshot, what is on the phone, the Selector, the ask
 * box and the round being edited in it, the action waiting to show, and Find inspiration.
 */
export function useWorkspaceModel(source: VariantsSource) {
  const snapshot = useVariantsSnapshot(source);
  const [mode, setMode] = useState<Mode>(() =>
    snapshot.project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow" ? "flow" : "screen",
  );
  const [chosenPlatform, setPlatform] = useState<Platform>("ios");
  const { phone, isNewScreen, preview } = usePhone(source, snapshot);
  const [isFinding, setFinding] = useState(false);
  const selector = useSelection();
  const askBox = useAskBox();
  const pending = usePendingAction(snapshot);
  const finds = useFinds(source);
  const naming = useNaming(source);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  // Once the workspace shows the round's Fixed, it no longer needs sending in its place.
  if (editing?.fixed != null && sameKeep(editing.fixed, snapshot.fixed))
    setEditing({ ...editing, fixed: null });
  // However an edit ends, its images stop loading into the box.
  const loading = editing?.loading;
  useEffect(() => () => loading?.abort(), [loading]);
  const isEditOver =
    isNewScreen || !snapshot.tree.variants.some((variant) => variant.id === editing?.ask.from);
  if (editing !== null && isEditOver) setEditing(null);
  const editedFrom = editing === null || isEditOver ? null : editing.ask.from;
  const view = shownView({ snapshot, phone, editedFrom, chosenPlatform, selector, mode });
  // A part or area belongs to the variant it was picked on, so it goes once asks grow from another.
  const isPartOver = isNewScreen || selector.part?.variant !== view?.from.id;
  if (selector.part !== null && isPartOver) selector.clear();
  if (selector.isSelecting && view?.isFromShown === false) selector.setSelecting(false);
  const restoredDraft = useRestoreDraft({
    source,
    snapshot,
    askBox,
    selector,
    isEditing: editing !== null,
    sent: pending.sentAsk,
    from: view?.from.id,
  });
  return {
    source,
    snapshot,
    asks: withoutSkipped(snapshot.asks, snapshot.tree),
    view,
    mode,
    setMode,
    setPlatform,
    /** Puts a variant on the phone, which the next ask then grows from. */
    preview,
    selector,
    askBox,
    pending,
    finds,
    /** The variants' names being changed; `null` when the source can't rename. */
    naming,
    /** The round being edited in the ask box; `null` otherwise. */
    editing,
    setEditing,
    /** The ask that made nothing, put back in the box: its images that couldn't be loaded, and its locks. */
    restoredDraft,
    isFinding,
    setFinding,
    composerInput,
    findButton,
    /** After an action that removes or disables the control it came from, focus goes to the ask box. */
    focusComposer: () => composerInput.current?.focus(),
  };
}

export type WorkspaceModel = ReturnType<typeof useWorkspaceModel>;
