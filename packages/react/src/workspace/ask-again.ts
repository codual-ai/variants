import { type Keep, MIN_EXPLORE } from "@codual/variants-core/browser";
import { roundLabel } from "../ask-rounds.js";
import { WAIT_OR_STOP } from "../asks/composer.js";
import type { RoundActions } from "../asks/round-actions.js";
import { loadReferences } from "../asks/saved-references.js";
import type { AskBox } from "../asks/use-ask-box.js";
import { ASPECT_ORDER } from "../fixed.js";
import type { ShownAsk } from "../shown-asks.js";
import type { ActionOutcome, Ask, AskMode, AskRequest, VariantsSource } from "../types.js";
import { type BeforeEdit, type Editing, sameKeep } from "./editing.js";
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

/** Sends the repeat with the round's kept references, or refuses when its images can't be loaded. */
export async function sendRepeat(source: VariantsSource, ask: Ask) {
  const request = repeatOf(ask);
  // A redo takes its references from the ask that made its variant, and is refused when a picture is gone.
  if (request.mode === "redo") return source.ask(request);
  const { references, missing } = await loadReferences(ask.references ?? []);
  if (missing > 0) return { ok: false, reason: IMAGES_GONE } satisfies ActionOutcome;
  return source.ask(references.length === 0 ? request : { ...request, references });
}

/** Why nothing can be sent with one click now: an ask is running, or an action is on its way; `null` when it can. */
export const waitsFor = ({ asks, pending }: WorkspaceModel): string | null =>
  pending.isWaiting || asks.some((ask) => ask.seconds === null) ? WAIT_OR_STOP : null;

/** Each round's Ask again, sent as a new round beside it, and Edit, which loads it into the ask box; a redo has none. */
export function roundActionsOf(model: WorkspaceModel, view: ShownView) {
  const { source, pending } = model;
  const off = waitsFor(model);
  return (ask: ShownAsk): RoundActions => ({
    off,
    notes: countNotes(ask),
    onAskAgain: () => {
      if (off === null) pending.run("ask", ask.from, () => sendRepeat(source, ask));
    },
    onEdit:
      ask.quickAsk === "redo"
        ? null
        : () => {
            if (off === null) editRound(model, view, ask);
          },
  });
}

/**
 * Loads a round into the ask box: its words and references, mode, count, Fixed and section, with its starting point
 * on the phone. Cancel puts back what was there before the first Edit.
 */
function editRound(model: WorkspaceModel, view: ShownView, ask: ShownAsk) {
  const before = model.editing?.before ?? boxBefore(model, view);
  const loading = new AbortController();
  showStart(model, ask);
  const fixed = fillBox(model, ask);
  model.setEditing({ ask, round: roundLabel(ask), before, fixed, missing: 0, loading });
  loadIntoBox(model, ask, loading.signal);
  model.focusComposer();
}

/** The ask box and workspace as they are now, for Cancel to put back. */
function boxBefore({ snapshot, askBox, selector }: WorkspaceModel, view: ShownView): BeforeEdit {
  return {
    draft: askBox.draft.contents,
    references: askBox.references.references,
    mode: askBox.chosenMode,
    count: askBox.count,
    part: selector.part,
    shown: view.shown.id,
    fixed: snapshot.fixed,
  };
}

/** Puts the round's starting point on the phone, with the round's section selected. */
function showStart({ selector, preview }: WorkspaceModel, ask: Ask) {
  preview(ask.from);
  selector.choose(ask.from, ask.selection);
}

/**
 * Fills the box with the round's words, mode and count, and sets Fixed to the round's. Returns the Fixed to send until
 * the workspace shows it, or `null` when it already does.
 */
function fillBox({ source, snapshot, askBox }: WorkspaceModel, ask: Ask): Keep | null {
  askBox.references.clear();
  fillWords(askBox, ask);
  fixTo(source, snapshot.fixed, ask.keep);
  return sameKeep(snapshot.fixed, ask.keep) ? null : ask.keep;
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

/** Puts the ask box and the workspace back as they were before Edit. */
export function cancelEdit(model: WorkspaceModel, editing: Editing) {
  const { source, snapshot, askBox, selector } = model;
  const { before } = editing;
  askBox.changeMode(before.mode);
  askBox.setCount(before.count);
  askBox.draft.restore(before.draft);
  askBox.references.clear();
  askBox.references.add(before.references);
  model.preview(before.shown);
  selector.restore(before.part);
  fixTo(source, snapshot.fixed, before.fixed);
  model.setEditing(null);
  model.focusComposer();
}

/** Sets Fixed to `next`, freeing aspects before fixing others so it always leaves room to explore. */
export function fixTo(source: VariantsSource, current: Keep, next: Keep) {
  const changed = ASPECT_ORDER.filter((aspect) => current[aspect] !== next[aspect]);
  for (const aspect of changed.filter((each) => !next[each])) source.fix(aspect, false);
  for (const aspect of changed.filter((each) => next[each])) source.fix(aspect, true);
}
