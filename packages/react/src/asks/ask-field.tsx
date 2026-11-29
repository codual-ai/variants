import { IMAGE_RULE } from "@codual/variants-core/browser";
import { X } from "lucide-react";
import type { ClipboardEvent, KeyboardEvent, RefObject } from "react";
import { QUICK_ASKS } from "../fixed.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import type { AskFrom, AskModeControl } from "./ask-box-props.js";
import type { AskDraft } from "./ask-draft.js";
import { FromLine } from "./from-line.js";
import { type AskReferences, ReferenceChips } from "./references.js";

const NOTE_PLACEHOLDER = "Add a note (optional)…";

interface AskFieldProps {
  readonly draft: AskDraft;
  readonly from: AskFrom;
  readonly mode: AskModeControl;
  readonly references: AskReferences;
  /** Whether a picture added was refused, for not being an image or past the limit. */
  readonly isRefused: boolean;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onPaste: (event: ClipboardEvent) => void;
}

/** Where the ask is written: what it grows from, the chip filled in, its references, then the words. */
export function AskField({
  draft,
  from,
  mode,
  references,
  isRefused,
  inputRef,
  onKeyDown,
  onPaste,
}: AskFieldProps) {
  const { preset } = draft;
  const isQuick = preset !== null && preset.quickAsk !== null;
  return (
    <>
      <FromLine
        askMode={mode.askMode}
        fromName={from.name}
        count={mode.count}
        onCountChange={mode.onCountChange}
      />
      {preset !== null && (
        <PresetTag
          label={preset.label}
          description={
            preset.quickAsk === null
              ? null
              : `${QUICK_ASKS[preset.quickAsk].makes} from ${from.name}. Starts when you send.`
          }
          onRemove={() => {
            draft.unfill();
            inputRef.current?.focus();
          }}
        />
      )}
      <ReferenceChips
        references={references.references}
        onRemove={(index) => references.removeWhere((_, at) => at === index)}
      />
      {isRefused && (
        <p role="alert" className="px-3 pt-2 text-variants-meta text-muted-foreground">
          {IMAGE_RULE}
        </p>
      )}
      <textarea
        ref={inputRef}
        aria-label="Your ask"
        placeholder={isQuick ? NOTE_PLACEHOLDER : from.placeholder}
        value={draft.text}
        onChange={(event) => draft.setText(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        className="block max-h-40 min-h-16 w-full resize-none overflow-y-auto bg-transparent px-3 pt-3 pb-1 text-variants-body outline-none field-sizing-content placeholder:text-variants-subtle"
      />
    </>
  );
}

/** The chip filled into the box, with what it will do, which × or Escape removes. */
function PresetTag({
  label,
  description,
  onRemove,
}: {
  readonly label: string;
  readonly description: string | null;
  readonly onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-1 px-3 pt-3">
      <span className="inline-flex h-6 items-center gap-1 self-start rounded-md bg-muted pr-1 pl-2 text-variants-meta font-medium">
        {label}
        <button
          type="button"
          aria-label={`Remove ${label}`}
          onClick={onRemove}
          className={cn("grid size-5 cursor-pointer place-items-center rounded hover:bg-accent", FOCUS_RING)}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </span>
      {description !== null && <p className="text-variants-meta text-muted-foreground">{description}</p>}
    </div>
  );
}
