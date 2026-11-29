import type { FormEvent, KeyboardEvent, ReactNode, RefObject } from "react";
import type { AskFind, AskFrom, AskModeControl, AskSending } from "./ask-box-props.js";
import { AskControls } from "./ask-controls.js";
import { type AskDraft, quickPreset } from "./ask-draft.js";
import { AskField } from "./ask-field.js";
import { ChangingLine, type ChangingLineProps } from "./changing-line.js";
import { EditingBar, type EditingControl } from "./editing-bar.js";
import { QuickAskChips } from "./quick-ask-chips.js";
import { type AskReferences, useReferenceInput } from "./references.js";

export const WAIT_OR_STOP = "Wait for this ask to finish, or stop it.";

interface ComposerProps {
  /** What is in the box: typed words, or a chip's ask filled in. */
  readonly draft: AskDraft;
  readonly references: AskReferences;
  readonly mode: AskModeControl;
  readonly from: AskFrom;
  readonly sending: AskSending;
  /** The lines under the box: what the ask changes and what stays fixed. */
  readonly changes: Omit<ChangingLineProps, "unavailable">;
  readonly find: AskFind;
  /** The round loaded into the box to edit and send again; `null` otherwise. */
  readonly editing: EditingControl | null;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  /** Called when one of the box's controls takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
  /** What shows above the box: why the last action failed. */
  readonly children?: ReactNode;
}

/** The one place to ask: the chips above, then what to ask, its controls, and what it changes and keeps. */
export function Composer(props: ComposerProps) {
  const { draft, references, mode, from, sending, changes } = props;
  const input = useReferenceInput(references);
  const typed = draft.text.trim();
  const isQuick = draft.preset !== null && draft.preset.quickAsk !== null;
  const canSend =
    sending.unavailable === null &&
    sending.running === null &&
    !sending.isSending &&
    (typed !== "" || isQuick) &&
    references.reading === 0;
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    sending.onAsk(
      typed,
      references.references.map(({ note: _note, ...reference }) => reference),
    );
    draft.clear();
    references.clear();
    input.clearRefused();
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape" && (draft.preset !== null || props.editing !== null)) {
      event.preventDefault();
      event.stopPropagation();
      if (props.editing !== null) props.editing.onCancel();
      else draft.unfill();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <>
      {props.editing !== null && <EditingBar {...props.editing} />}
      {from.quickAsks.length > 0 && (
        <QuickAskChips
          quickAsks={from.quickAsks}
          fromName={from.name}
          onFill={(quickAsk) => {
            draft.fill(quickPreset(quickAsk));
            mode.onAskModeChange("explore");
            props.inputRef.current?.focus();
          }}
        />
      )}
      <form
        aria-label="Ask for variants"
        onSubmit={send}
        onDragOver={(event) => event.preventDefault()}
        onDrop={input.addPastedOrDropped}
        className="overflow-hidden rounded-xl border border-border bg-background shadow-variants-sm focus-within:ring-2 focus-within:ring-ring"
      >
        {props.children}
        <AskField
          draft={draft}
          from={from}
          mode={mode}
          references={references}
          isRefused={input.isRefused}
          inputRef={props.inputRef}
          onKeyDown={sendOnEnter}
          onPaste={input.addPastedOrDropped}
        />
        <AskControls
          mode={mode}
          isFull={references.isFull}
          onAddReference={(reference) => references.add([reference])}
          onFiles={input.addFiles}
          find={props.find}
          running={sending.running}
          canSend={canSend}
          onControlFocus={props.onControlFocus}
        />
        <ChangingLine
          {...changes}
          unavailable={sending.unavailable ?? (sending.running === null ? null : WAIT_OR_STOP)}
          fixed={draft.preset?.fixed ?? changes.fixed}
        />
      </form>
    </>
  );
}
