import type { Reference } from "@codual/variants-core/browser";
import { scopeLabel } from "../ask-summary.js";
import { selectedAreaOf } from "../asks/area-ask.js";
import { type AskPreset, suggestionPreset } from "../asks/ask-draft.js";
import type { QuickAsk } from "../fixed.js";
import type { Suggestion } from "../types.js";
import { askTarget } from "./editing.js";
import { cancelEdit } from "./retry.js";
import { askFrom, boxAsk } from "./send-ask.js";
import { CURRENT_SCREEN, type ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

const QUICK_ASK_CHIPS: readonly QuickAsk[] = ["new-concepts", "new-designs"];

/** The ask box's grouped props, and suggesting an ask, wired to the workspace. */
export function askingOf(model: WorkspaceModel, view: ShownView, onOpenFixed: () => void) {
  const { source, snapshot, asks, askBox, pending, selector } = model;
  const { draft, count } = askBox;
  const { whole, regions } = view;
  const { editing } = model;
  const { from, fixed, selection, hasBase } = askTarget(editing, view, snapshot.fixed, snapshot.tree);
  // Refine changes the base itself, so there is nothing to refine before you continue from a variant.
  const askMode = hasBase ? askBox.chosenMode : "explore";
  const ask = askFrom({ source, from, count, screen: view.screen, whole });
  const send = (text: string, references: readonly Reference[], preset: AskPreset | null) => {
    const options = boxAsk({ text, references, preset }, { fixed, selection, whole, mode: askMode });
    if (!pending.run("ask", from, () => ask(options))) return;
    selector.choose(null);
    editing?.loading.abort();
    model.setEditing(null);
  };
  const fromName = hasBase ? (snapshot.details[from]?.name ?? from) : CURRENT_SCREEN;
  const running = asks.find((each) => each.seconds === null);
  const stopAsk = source.stop?.bind(source);
  const stop =
    running === undefined || stopAsk === undefined
      ? null
      : {
          isStopping: pending.isWaitingFor("stop", running.id),
          onStop: () => void pending.run("stop", running.id, () => stopAsk(running.id)),
        };
  const showsChips =
    hasBase && editing === null && draft.text === "" && running === undefined && !pending.isWaitingFor("ask");
  return {
    stop,
    suggest: (suggestion: Suggestion) => {
      model.setMode(suggestion.mode);
      askBox.changeMode("explore");
      draft.fill(suggestionPreset(suggestion));
      model.focusComposer();
    },
    composer: {
      draft,
      references: askBox.references,
      mode: {
        askMode,
        canRefine: hasBase,
        onAskModeChange: askBox.changeMode,
        count,
        onCountChange: askBox.setCount,
      },
      from: {
        name: fromName,
        quickAsks: showsChips ? QUICK_ASK_CHIPS : [],
        placeholder: askMode === "refine" ? "What should change?" : "What should the variants try?",
      },
      sending: {
        running: stop,
        isSending: pending.isWaiting,
        unavailable: view.unavailable,
        onAsk: (text: string, references: readonly Reference[]) => send(text, references, draft.preset),
      },
      changes: {
        selection,
        scope: scopeLabel(selection, regions),
        wholeScope: scopeLabel(whole, regions),
        fixed,
        isSelecting: selector.isSelecting,
        area: selectedAreaOf(selection, view.screen),
        onClearPart: selector.clear,
        onOpenFixed,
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
        editing === null
          ? null
          : {
              label: `Editing ${editing.round} · from ${fromName}`,
              note: missingNote(editing.missing),
              onCancel: () => cancelEdit(model, view, editing),
            },
      inputRef: model.composerInput,
      onControlFocus: () => selector.setSelecting(false),
    },
  };
}

/** "1 image couldn't be loaded", when some of the round's images couldn't be put back in the box. */
const missingNote = (missing: number) =>
  missing === 0 ? null : `${missing === 1 ? "1 image" : `${missing} images`} couldn't be loaded`;
