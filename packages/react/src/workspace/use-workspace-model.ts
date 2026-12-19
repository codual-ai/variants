import { archivedVariants, nearestKept, type Platform } from "@codual/variants-core/browser";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAskBox } from "../asks/use-ask-box.js";
import { useFinds } from "../finds/use-finds.js";
import { usePanelMemory } from "../panel/panel-memory.js";
import { type NameOfScreen, withGivenNames } from "../screen-name.js";
import { listedAsks, withoutSkipped } from "../shown-asks.js";
import type { AppScreen, Mode, VariantsSource } from "../types.js";
import { useVariantsSnapshot } from "../use-variants.js";
import { useDesignActions } from "./design-actions.js";
import type { Editing } from "./editing.js";
import { usePendingAction } from "./pending-action.js";
import { useRestoreDraft } from "./restore-draft.js";
import { shownView } from "./shown-view.js";
import { useCompare } from "./use-compare.js";
import { useNaming } from "./use-naming.js";
import { usePhone } from "./use-phone.js";
import { usePullRequestFlow } from "./use-pull-request-flow.js";
import { useSelection } from "./use-selection.js";
import { useStars } from "./use-stars.js";

export interface WorkspaceModelOptions {
  /**
   * Names the app's screens, for a host with its own names for them; a screen it has none for keeps a readable form
   * of its code's name. Keep it the same function until a name changes.
   */
  readonly nameOfScreen?: NameOfScreen | undefined;
}

/**
 * Everything the workspace's parts share: the source and its snapshot, what is on the phone, the Selector, the ask
 * box and the round being edited in it, the action waiting to show, and Find inspiration.
 */
export function useWorkspaceModel(source: VariantsSource, { nameOfScreen }: WorkspaceModelOptions = {}) {
  const latest = useVariantsSnapshot(source);
  const snapshot = useMemo(
    () => (nameOfScreen === undefined ? latest : withGivenNames(latest, nameOfScreen)),
    [latest, nameOfScreen],
  );
  const [mode, setMode] = useState<Mode>(() =>
    snapshot.project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow" ? "flow" : "screen",
  );
  const [chosenPlatform, setPlatform] = useState<Platform>("ios");
  const { phone, isNewScreen, preview } = usePhone(source, snapshot);
  const [isFinding, setFinding] = useState(false);
  const selector = useSelection();
  const askBox = useAskBox();
  const pending = usePendingAction(snapshot);
  const designActions = useDesignActions(snapshot);
  const finds = useFinds(source);
  const compare = useCompare(snapshot, phone);
  const naming = useNaming(source);
  const stars = useStars(source, snapshot);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const now = useRef({ editing, askBox });
  useEffect(() => {
    now.current = { editing, askBox };
  });
  // However an edit ends, its images stop loading into the box.
  const loading = editing?.loading;
  useEffect(() => () => loading?.abort(), [loading]);
  const isEditOver =
    isNewScreen || !snapshot.tree.variants.some((variant) => variant.id === editing?.ask.from);
  if (editing !== null && isEditOver) setEditing(null);
  // An edited round whose start is archived starts from the nearest kept design, as the phone does.
  const editedFrom =
    editing === null || isEditOver
      ? null
      : nearestKept(snapshot.tree, editing.ask.from, archivedVariants(snapshot.asks, snapshot.archived));
  const view = shownView({ snapshot, phone, editedFrom, chosenPlatform, selector, mode });
  // A part or area belongs to the variant it was picked on, so it goes once asks grow from another.
  const isPartOver = isNewScreen || selector.part?.variant !== view?.from.id;
  if (selector.part !== null && isPartOver) selector.clear();
  if (selector.isSelecting && (view?.isFromShown === false || compare.isOn)) selector.setSelecting(false);
  const restoredDraft = useRestoreDraft({
    snapshot,
    askBox,
    selector,
    isEditing: editing !== null,
    sent: pending.sentAsk,
    from: view?.from.id,
  });
  const panel = usePanelMemory(view?.shown.id);
  const pullRequestFlow = usePullRequestFlow({ source, snapshot, designActions, shownId: view?.shown.id });
  const shownAsks = withoutSkipped(snapshot.asks, snapshot.tree, snapshot.queue.asks, snapshot.archived);
  return {
    source,
    snapshot,
    /** The rounds listed, a thin archived one among them while a kept one is nested in it. */
    asks: listedAsks(shownAsks),
    /** The archived rounds, in the order asked. */
    archived: shownAsks.filter(({ isArchived }) => isArchived),
    view,
    mode,
    setMode,
    setPlatform,
    /** Puts a variant on the phone, which the next ask then grows from. */
    preview,
    /** Opens another screen or flow, in the mode it takes. */
    openScreen: (screen: AppScreen) => {
      source.open(screen.id);
      setMode(screen.kind);
    },
    selector,
    /** Two designs side by side, which leaves the phone as it is. */
    compare,
    askBox,
    pending,
    /** Each design's Save as branch or Create pull request, tracked on its own. */
    designActions,
    /** Create pull request's steps for the variant on the phone. */
    pullRequestFlow,
    /** What the left panel remembers while the workspace is open. */
    panel,
    finds,
    /** The variants' names being changed; `null` when the source can't rename. */
    naming,
    /** The open screen's stars; `null` when the source can't star. */
    stars,
    /** The round being edited in the ask box; `null` otherwise. */
    editing,
    setEditing,
    /** The edit and the ask box as they are now, not as this render saw them, for answers that come later. */
    current: () => now.current,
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
