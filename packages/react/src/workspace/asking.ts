import { type Aspect, NOTHING_FIXED, type Reference, type Selection } from "@codual/variants-core/browser";
import { partName, scopeLabel } from "../ask-summary.js";
import { selectedAreaOf } from "../asks/area-ask.js";
import type { AskSending } from "../asks/ask-box-props.js";
import { isRunning, queueFull } from "../shown-asks.js";
import type { AskMode, Region, Suggestion } from "../types.js";
import { cancelEdit, editingNotes } from "./ask-again.js";
import type { PendingAction } from "./pending-action.js";
import { askFrom, boxAsk } from "./send-ask.js";
import type { ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** The ask box's grouped props, and suggesting an ask, wired to the workspace. */
export function askingOf(model: WorkspaceModel, view: ShownView) {
  const { source, snapshot, asks, askBox, pending, selector } = model;
  const { draft, count } = askBox;
  const { whole, regions, selection, fromName } = view;
  const { editing } = model;
  const from = view.from.id;
  const askMode = askBox.chosenMode;
  const isRefine = askMode === "refine";
  // A Refine makes the one change it asks for, whatever that is, so it locks nothing. An edited round, or an ask put
  // back, locks its own things for its ask alone; others lock what every ask does.
  const ownFixed = isRefine ? NOTHING_FIXED : (editing?.fixed ?? model.restoredDraft.fixed);
  const fixed = ownFixed ?? snapshot.fixed;
  const fixOwn = (aspect: Aspect, isFixed: boolean) => {
    if (editing === null) return model.restoredDraft.fix(aspect, isFixed);
    model.setEditing((current) => current && { ...current, fixed: { ...current.fixed, [aspect]: isFixed } });
  };
  const ask = askFrom({ source, from, count, screen: view.screen, whole, screenName: view.askedScreenName });
  const send = (text: string, references: readonly Reference[], preset: Suggestion | null) => {
    const options = boxAsk(
      { text, references, preset },
      { fixed, isOnce: ownFixed !== null, selection, mode: askMode },
    );
    if (!pending.run("ask", from, () => ask(options))) return;
    selector.restore(null);
    model.setEditing(null);
  };
  const running = asks.find(isRunning);
  const stopAsk = source.stop?.bind(source);
  const stop =
    running === undefined || stopAsk === undefined
      ? null
      : {
          isStopping: pending.isWaitingFor("stop", running.id),
          onStop: () => void pending.run("stop", running.id, () => stopAsk(running.id)),
        };
  return {
    stop,
    suggest: (suggestion: Suggestion) => {
      model.setMode(suggestion.mode);
      askBox.changeMode("explore");
      selector.clear();
      draft.fill(suggestion);
      model.focusComposer();
    },
    composer: {
      draft,
      references: askBox.references,
      mode: {
        askMode,
        onAskModeChange: askBox.changeMode,
        count,
        onCountChange: askBox.setCount,
      },
      from: {
        name: fromName,
        isCurrentScreen: view.from.parent === null,
        placeholder: placeholderFor(askMode, selection, regions),
        screen: null,
      },
      sending: {
        isQueuing: asks.some((each) => each.seconds === null),
        waiting: boxWaitsFor(pending),
        unavailable: view.unavailable ?? queueFull(asks),
        onAsk: (text: string, references: readonly Reference[]) => send(text, references, draft.preset),
      },
      scope: {
        selection,
        name: scopeLabel(selection, regions),
        wholeName: scopeLabel(whole, regions),
        isSelecting: selector.isSelecting,
        area: selectedAreaOf(selection, view.screen),
        onClearPart: () => {
          selector.clear();
          model.focusComposer();
        },
      },
      lock: isRefine
        ? null
        : {
            locked: draft.preset?.fixed ?? fixed,
            settings: {
              fixed,
              isForThisAsk: ownFixed !== null,
              preset: draft.preset,
              scope: selection.kind,
              onFixedChange: ownFixed === null ? source.fix.bind(source) : fixOwn,
            },
          },
      find: {
        onOpen:
          source.find === undefined
            ? undefined
            : () => {
                model.setFinding(true);
                selector.setSelecting(false);
              },
        buttonRef: model.findButton,
      },
      editing:
        editing === null || editing.queueLabel === "dropped"
          ? null
          : {
              label: `Editing ${editing.round} · from ${fromName}`,
              notes: editingNotes(editing, askMode, count),
              onCancel: () => cancelEdit(model, editing),
            },
      inputRef: model.composerInput,
      onControlFocus: () => selector.setSelecting(false),
    },
  };
}

/** What the ask box waits for Codual to take: an ask it sent, another click, or nothing. */
function boxWaitsFor(pending: PendingAction): AskSending["waiting"] {
  if (pending.isWaitingFor("ask")) return "its ask";
  return pending.isWaiting ? "another click" : "nothing";
}

/** The box's hint: what to say about the section selected, or about the whole screen. */
function placeholderFor(askMode: AskMode, selection: Selection, regions: readonly Region[]): string {
  if (selection.kind === "part")
    return `What should change in ${partName(selection, regions) ?? "the selected area"}?`;
  return askMode === "refine" ? "What should change?" : "What should the variants try?";
}
