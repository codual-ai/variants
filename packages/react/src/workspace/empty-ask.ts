import { askText, quoted } from "../ask-rounds.js";
import type { EmptyAskLineProps } from "../asks/empty-ask-line.js";
import { queueFull } from "../shown-asks.js";
import { missingNotes, sendRepeat } from "./ask-again.js";
import { nameOfStart, type ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** The line above the ask box about the last ask, when it made nothing; `null` otherwise. */
export function emptyAskLineOf(model: WorkspaceModel, view: ShownView): EmptyAskLineProps | null {
  const { source, snapshot, pending } = model;
  if (snapshot.emptyAsk === null) return null;
  const { ask, why, isReply = false } = snapshot.emptyAsk;
  const start = nameOfStart(snapshot, ask.from);
  const off = queueFull(model.asks);
  return {
    isReply,
    why: [why, ...missingNotes(model.restoredDraft.missing)].join(" "),
    tip:
      ask.quickAsk === "redo"
        ? `Redoes ${start} again.`
        : `Sends ${quoted(askText(ask), ask.quickAsk === null)} again, from ${start}.`,
    off,
    isWaiting: pending.isWaiting,
    // Exactly the ask that made nothing, from where it started, whatever is in the box now.
    onAskAgain: () => {
      if (off === null)
        pending.run("oneClickAsk", ask.from, () => sendRepeat(source, ask, view.askedScreenName));
      model.focusComposer();
    },
    onDismiss: () => {
      source.dismissEmptyAsk(ask.id);
      model.focusComposer();
    },
  };
}
