import type { FormEvent, KeyboardEvent, ReactNode, RefObject } from "react";
import type { AskFind, AskFrom, AskModeControl, AskSending } from "./ask-box-props.js";
import { AskChips } from "./ask-chips.js";
import { AskControls } from "./ask-controls.js";
import type { AskDraft } from "./ask-draft.js";
import { AskField } from "./ask-field.js";
import { EditingBar, type EditingControl } from "./editing-bar.js";
import type { LockChipProps } from "./lock-chip.js";
import { type AskReferences, useReferenceInput } from "./references.js";
import type { ScopeChipProps } from "./scope-chip.js";

interface ComposerProps {
  /** What is in the box: typed words, or a starter ask filled in. */
  readonly draft: AskDraft;
  readonly references: AskReferences;
  readonly mode: AskModeControl;
  readonly from: AskFrom;
  readonly sending: AskSending;
  readonly scope: ScopeChipProps;
  readonly lock: LockChipProps | null;
  readonly find: AskFind;
  /** The round loaded into the box to edit and send again; `null` otherwise. */
  readonly editing: EditingControl | null;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  /** Called when one of the box's controls takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
  /** What shows above the box: why the last action failed. */
  readonly children?: ReactNode;
  /** A host's own control, first in the box's row of controls. */
  readonly accessory?: ReactNode;
  /** Whether the chips come before the controls, so send is in the box's corner. */
  readonly hasSendInCorner: boolean;
}

/** The one place to ask: what to ask, its controls, and what it changes and locks. */
export function Composer(props: ComposerProps) {
  const { draft, references, mode, from, sending } = props;
  const input = useReferenceInput(references);
  const typed = draft.text.trim();
  const canSend =
    sending.unavailable === null && sending.waiting === "nothing" && typed !== "" && references.reading === 0;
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
  const controls = (
    <AskControls
      mode={mode}
      isFull={references.isFull}
      onAddReference={(reference) => references.add([reference])}
      onFiles={input.addFiles}
      find={props.find}
      isQueuing={sending.isQueuing}
      isSending={sending.waiting === "its ask"}
      canSend={canSend}
      onControlFocus={props.onControlFocus}
      accessory={props.accessory}
    />
  );
  const chips = (
    <AskChips
      unavailable={sending.unavailable}
      scope={props.scope}
      lock={props.lock}
      onControlFocus={props.onControlFocus}
      isOwnRow={!props.hasSendInCorner}
    />
  );
  return (
    <>
      {props.editing !== null && <EditingBar {...props.editing} />}
      <form
        aria-label="Ask for variants"
        data-variants-part="ask-box"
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
        {props.hasSendInCorner ? chips : controls}
        {props.hasSendInCorner ? controls : chips}
      </form>
    </>
  );
}
