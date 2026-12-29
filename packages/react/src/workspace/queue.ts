import { askText, roundLabel } from "../ask-rounds.js";
import type { QueueActions } from "../asks/queue-buttons.js";
import type { AskBox } from "../asks/use-ask-box.js";
import type { ShownAsk } from "../shown-asks.js";
import type { ActionOutcome } from "../types.js";
import { editRound, restoreBox } from "./ask-again.js";
import type { Editing } from "./editing.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

const WAITING = "In the queue · starts when the one before it is done";
const HELD = "In the queue · Codual restarted, so it waits for Start";
const BOX_IN_USE = "Send or clear what’s in the ask box first, so neither is lost.";
export const STILL_QUEUED = "Codual didn’t answer, so the ask may still be in the queue.";
/** Sooner than an action's own time limit, so the box is put back with why. */
export const EDIT_ANSWER_MS = 20_000;

const holdsAnything = ({ draft, references }: AskBox) =>
  draft.preset !== null || draft.text.trim() !== "" || references.references.length + references.reading > 0;

/** Whether the ask box holds anything, or an edit that shows its label. */
const isBoxInUse = (editing: Editing | null, askBox: AskBox) =>
  (editing !== null && editing.queueLabel !== "dropped") || holdsAnything(askBox);

/** What each queued ask says, and its Start, Edit and Remove, each sent once and taken only as Codual says. */
export function queueActionsOf(model: WorkspaceModel, view: ShownView) {
  const { source, snapshot, pending } = model;
  const [next] = snapshot.queue.asks;
  const editOff = isBoxInUse(model.editing, model.askBox) ? BOX_IN_USE : null;
  return (ask: ShownAsk): QueueActions => {
    const isHeldHere = snapshot.queue.isHeld && ask.id === next?.id;
    return {
      words: isHeldHere ? HELD : WAITING,
      isWaiting: pending.isWaiting,
      editOff,
      onStart: isHeldHere ? () => void pending.run("start", ask.id, () => source.startQueue(ask.id)) : null,
      // A redo has no words of its own to edit.
      onEdit: ask.quickAsk === "redo" ? null : () => editQueued(model, view, ask),
      onRemove: () => {
        pending.run("unqueue", ask.id, () => source.unqueue(ask.id));
        model.focusComposer();
      },
    };
  };
}

/**
 * Takes an ask out of the queue into the ask box. One Codual didn't take out, as it started meanwhile or no answer
 * came, puts the box back as it was, or keeps its words without the "Editing" label if other words were typed
 * since; one taken out after all, too late, comes back into an empty box, or its words are said.
 */
function editQueued(model: WorkspaceModel, view: ShownView, ask: ShownAsk) {
  model.pending.run("unqueue", ask.id, () => {
    const editing = editRound(model, view, ask, "shown");
    const taken = model.source.unqueue(ask.id);
    return (
      taken &&
      answerWithin(taken, () => tookLate(model, view, ask)).then((outcome) => {
        if (!outcome.ok) endRefusedEdit(model, editing);
        return outcome;
      })
    );
  });
}

/**
 * After Codual didn't take the ask out: the box goes back as it was while it holds the ask's words as they came out,
 * or none; words typed since stay, only without the "Editing" label, as the ask is still in the queue.
 */
function endRefusedEdit(model: WorkspaceModel, edit: Editing) {
  const { editing, askBox } = model.current();
  if (editing?.loading !== edit.loading) return;
  const { text } = askBox.draft;
  if (text === edit.ask.text || text.trim() === "") return restoreBox(model, edit);
  model.setEditing((current) => current && { ...current, queueLabel: "dropped" });
}

function tookLate(model: WorkspaceModel, view: ShownView, ask: ShownAsk) {
  const { editing, askBox } = model.current();
  if (!isBoxInUse(editing, askBox)) return void editRound(model, view, ask, "shown");
  model.pending.note(
    "unqueue",
    ask.id,
    `Codual took ${roundLabel(ask)} out of the queue after all. It asked: “${askText(ask)}”`,
  );
}

/** How Codual answered, or that it didn't in time, so the ask may still wait in the queue; `onLateTake` if it took it. */
function answerWithin(answer: Promise<ActionOutcome>, onLateTake: () => void): Promise<ActionOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<ActionOutcome>((resolve) => {
    timer = setTimeout(() => {
      resolve({ ok: false, reason: STILL_QUEUED });
      void answer.then((outcome) => outcome.ok && onLateTake());
    }, EDIT_ANSWER_MS);
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}
