import { MIN_EXPLORE } from "@codual/variants-core/browser";
import { roundLabel } from "../ask-rounds.js";
import type { RoundActions } from "../asks/round-actions.js";
import { loadReferences } from "../asks/saved-references.js";
import type { AskBox } from "../asks/use-ask-box.js";
import { queueFull, type ShownAsk } from "../shown-asks.js";
import type { ActionOutcome, Ask, AskMode, AskRequest, VariantsSource } from "../types.js";
import type { BeforeEdit, Editing } from "./editing.js";
import { namedScreen } from "./send-ask.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

const IMAGES_GONE = "Codual can't find this ask's images any more. Send it from the ask box with new ones.";

/** Said for a round saved when an Explore could make 1. */
const AT_LEAST = `Explore now makes at least ${MIN_EXPLORE} variants, so Ask again and Edit ask for ${MIN_EXPLORE}.`;

/**
 * The ask that repeats a round, without its references: the same words, starting point, Fixed, mode, count and
 * section, or the fewest an Explore makes now when the round asked for fewer; or another redo of the same variant.
 */
function repeatOf(ask: Ask): AskRequest {
  if (ask.quickAsk === "redo") return { mode: "redo", from: ask.from };
  const base = {
    text: ask.text,
    quickAsk: ask.quickAsk,
    from: ask.from,
    selection: ask.selection,
    keep: ask.keep,
    keepOnce: true,
  } as const;
  if (ask.mode === "refine") return { ...base, mode: "refine" };
  return { ...base, mode: "explore", count: Math.max(MIN_EXPLORE, countOf(ask)) };
}

/** How many a round asked for; one saved before its count was kept, as many as it made. */
const countOf = (ask: Ask) => ask.count ?? ask.variants.length;

/** That a round's count is fewer than an Explore makes now, so it asks for more; nothing otherwise. */
const countNotes = (ask: Ask): readonly string[] =>
  ask.mode === "explore" && countOf(ask) < MIN_EXPLORE ? [AT_LEAST] : [];

/**
 * Sends the repeat with the round's kept references, or refuses when its images can't be loaded; `screenName` is what
 * the page calls the screen now.
 */
export async function sendRepeat(source: VariantsSource, ask: Ask, screenName: string | undefined) {
  const repeat = repeatOf(ask);
  // A redo takes its references from the ask that made its variant, and is refused when a picture is gone.
  if (repeat.mode === "redo") return source.ask(repeat);
  const { references, missing } = await loadReferences(ask.references ?? []);
  if (missing > 0) return { ok: false, reason: IMAGES_GONE } satisfies ActionOutcome;
  const request = { ...repeat, ...namedScreen(screenName) };
  return source.ask(references.length === 0 ? request : { ...request, references });
}

export const ONE_MOMENT = "One moment: Codual is taking the last action.";

/** Why nothing can be sent with one click now: an action is on its way, or the queue is full; `null` when it can. */
export const waitsFor = ({ asks, pending }: WorkspaceModel): string | null =>
  pending.isWaiting ? ONE_MOMENT : queueFull(asks);

/** Each round's Ask again, sent as a new round beside it, and Edit, which loads it into the ask box; a redo has none. */
export function roundActionsOf(model: WorkspaceModel, view: ShownView) {
  const { source, pending } = model;
  const off = waitsFor(model);
  return (ask: ShownAsk): RoundActions => ({
    off,
    notes: countNotes(ask),
    onAskAgain: () => {
      if (off === null) pending.run("ask", ask.from, () => sendRepeat(source, ask, view.askedScreenName));
    },
    onEdit:
      ask.quickAsk === "redo"
        ? null
        : () => {
            if (off === null) editRound(model, view, ask, null);
          },
  });
}

/**
 * Loads a round into the ask box: its words and references, mode, count, Fixed and section, with its starting point
 * on the phone. Cancel puts back what was there before the first Edit.
 */
export function editRound(
  model: WorkspaceModel,
  view: ShownView,
  ask: ShownAsk,
  queueLabel: Editing["queueLabel"],
): Editing {
  // An ask taken out of the queue is the box's own, so Cancel of another edit puts it back.
  const before = model.editing?.queueLabel === null ? model.editing.before : boxBefore(model, view);
  const loading = new AbortController();
  showStart(model, ask);
  fillBox(model, ask);
  const editing = { ask, round: roundLabel(ask), before, fixed: ask.keep, missing: 0, loading, queueLabel };
  model.setEditing(editing);
  loadIntoBox(model, ask, loading.signal);
  model.focusComposer();
  return editing;
}

/** The ask box and workspace as they are now, for Cancel to put back. */
function boxBefore({ askBox, selector }: WorkspaceModel, view: ShownView): BeforeEdit {
  return {
    draft: askBox.draft.contents,
    references: askBox.references.references,
    mode: askBox.chosenMode,
    count: askBox.count,
    part: selector.part,
    shown: view.shown.id,
  };
}

/** Puts the round's starting point on the phone, with the round's section selected. */
function showStart({ selector, preview }: WorkspaceModel, ask: Ask) {
  preview(ask.from);
  selector.choose(ask.from, ask.selection);
}

/** Fills the box with the round's words, mode and count. */
function fillBox({ askBox }: WorkspaceModel, ask: Ask) {
  askBox.references.clear();
  fillWords(askBox, ask);
}

/** Fills the box with an ask's words, mode and count. */
export function fillWords(askBox: AskBox, ask: Ask) {
  const repeat = repeatOf(ask);
  askBox.changeMode(ask.mode);
  if (repeat.mode === "explore") askBox.setCount(repeat.count);
  askBox.draft.restore({ text: ask.text, preset: null, typed: "" });
}

/** Puts the round's kept references in the box as they load, unless the edit ended or changed first. */
function loadIntoBox(model: WorkspaceModel, ask: Ask, signal: AbortSignal) {
  const kept = ask.references ?? [];
  if (kept.length === 0) return;
  const loading = loadReferences(kept, signal).then(({ references, missing }) => {
    if (signal.aborted) return [];
    if (missing > 0) model.setEditing(withMissing(ask, missing));
    return references;
  });
  void model.askBox.references.addWhileReading(kept.length, loading);
}

/** What of the round the box doesn't hold: images that couldn't be loaded, and its count while the box asks for more. */
export function editingNotes({ ask, missing }: Editing, askMode: AskMode, count: number): readonly string[] {
  const images = missingNotes(missing);
  return askMode === "explore" && count === MIN_EXPLORE ? [...images, ...countNotes(ask)] : images;
}

/** That `missing` of an ask's images couldn't be loaded into the box; nothing for none. */
export const missingNotes = (missing: number): readonly string[] =>
  missing === 0 ? [] : [`${missing === 1 ? "1 image" : `${missing} images`} couldn't be loaded`];

const withMissing = (ask: Ask, missing: number) => (editing: Editing | null) =>
  editing?.ask.id === ask.id ? { ...editing, missing } : editing;

/** Ends an edit: an ask taken out of the queue stays in the box, without its label; a round's puts the box back. */
export function cancelEdit(model: WorkspaceModel, editing: Editing) {
  if (editing.queueLabel === null) return restoreBox(model, editing);
  model.setEditing((current) => current && { ...current, queueLabel: "dropped" });
  model.focusComposer();
}

/** Puts the ask box and the workspace back as they were before Edit. */
export function restoreBox(model: WorkspaceModel, editing: Editing) {
  const { askBox, selector } = model;
  const { before } = editing;
  askBox.changeMode(before.mode);
  askBox.setCount(before.count);
  askBox.draft.restore(before.draft);
  askBox.references.clear();
  askBox.references.add(before.references);
  model.preview(before.shown);
  selector.restore(before.part);
  model.setEditing(null);
  model.focusComposer();
}
