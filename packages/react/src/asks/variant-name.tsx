import { MAX_VARIANT_NAME } from "@codual/variants-core/browser";
import { type FocusEvent, type KeyboardEvent, type RefObject, useEffect, useRef } from "react";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import type { NameEdit, NamePlace, Naming } from "../workspace/use-naming.js";

/** The name and its box take the same place, and neither's outline takes room. */
const PLACE = "min-w-0 rounded-md [grid-area:1/1]";
const BOX_RING = "ring-1 ring-input focus:ring-2 focus:ring-ring";
const NAME_RING = `hover:ring-1 hover:ring-input ${FOCUS_RING}`;

/** A variant whose name can be changed. */
export interface Renaming {
  readonly variant: string;
  readonly screen: string;
  readonly naming: Naming;
}

interface VariantNameProps extends Renaming {
  readonly name: string;
  readonly place: NamePlace;
  /** How the name sits there, and its box with it. */
  readonly className: string;
}

/** A variant's name, which turns into a box to rename it where it stands. */
export function VariantName({ variant, screen, name, naming, place, className }: VariantNameProps) {
  const nameButton = useRef<HTMLButtonElement>(null);
  const closedByKey = useRef(false);
  const edit = naming.edits.find((each) => each.variant === variant);
  const isSaving = edit?.state.kind === "saving";
  const isOpen = edit?.place === place && edit.state.kind === "typing";
  useEffect(() => {
    if (!isOpen && closedByKey.current) nameButton.current?.focus();
    closedByKey.current = false;
  }, [isOpen]);
  return (
    <span className="grid min-w-0">
      {isOpen ? (
        <>
          {/* Keeps the name's room, so nothing below moves. */}
          <span aria-hidden className={cn(PLACE, className, "invisible")}>
            {name}
          </span>
          <NameBox edit={edit} naming={naming} className={className} closedByKey={closedByKey} />
        </>
      ) : (
        <button
          ref={nameButton}
          type="button"
          title="Rename"
          aria-disabled={isSaving || undefined}
          onClick={() => !isSaving && naming.type({ variant, screen, name, text: edit?.text ?? name, place })}
          className={cn(PLACE, className, "cursor-text justify-self-start text-left", NAME_RING)}
        >
          {isSaving ? edit.text.trim() || name : name}
        </button>
      )}
    </span>
  );
}

interface NameBoxProps extends Pick<VariantNameProps, "naming" | "className"> {
  readonly edit: NameEdit;
  /** Set as Enter or Escape closes it, which sends the keyboard to the name. */
  readonly closedByKey: RefObject<boolean>;
}

function NameBox({ edit, naming, className, closedByKey }: NameBoxProps) {
  const box = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);
  const latest = useRef({ edit, naming });
  useEffect(() => {
    latest.current = { edit, naming };
  });
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    box.current?.focus();
    box.current?.select();
    // Another window or chat can take the box away mid-edit, as by opening another screen: what was typed is saved,
    // once it's really gone rather than mounted again at once, as StrictMode does.
    return () => {
      isMounted.current = false;
      queueMicrotask(() => {
        const { edit: last, naming: saving } = latest.current;
        if (!isMounted.current && !isDone.current && last.text !== last.name) saving.save(last);
      });
    };
  }, []);
  const finish = (act: (edit: NameEdit) => void) => {
    isDone.current = true;
    act(edit);
  };
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    // Nothing typed here is a shortcut.
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    // The name takes the keyboard next, and the same press must not open it again.
    event.preventDefault();
    closedByKey.current = true;
    finish(event.key === "Enter" ? naming.save : naming.cancel);
  };
  return (
    <input
      ref={box}
      aria-label="Variant name"
      value={edit.text}
      size={1}
      maxLength={MAX_VARIANT_NAME}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => naming.type({ ...edit, text: event.target.value })}
      onKeyDown={press}
      onBlur={({ currentTarget }: FocusEvent<HTMLInputElement>) => {
        // The window losing focus isn't clicking away.
        if (currentTarget !== document.activeElement) finish(naming.save);
      }}
      className={cn(PLACE, className, "h-[1lh] self-start bg-transparent outline-none", BOX_RING)}
    />
  );
}

interface NameFailureProps {
  readonly edit: NameEdit;
  readonly naming: Naming;
  /** Called when a button here is used, which takes the buttons away. */
  readonly onAnswered: () => void;
}

/** Why a name couldn't be saved, and ways to save it again or let it go; nothing for one that can still be. */
export function NameFailure({ edit, naming, onAnswered }: NameFailureProps) {
  if (edit.state.kind !== "failed") return null;
  const answer = (act: (edit: NameEdit) => void) => () => {
    act(edit);
    onAnswered();
  };
  return (
    <p role="alert" className="pb-2 text-variants-meta text-muted-foreground">
      {edit.text.trim() === ""
        ? `${edit.name} couldn’t go back to your agent’s name.`
        : `“${edit.text.trim()}” wasn’t saved as ${edit.name}’s name.`}{" "}
      {edit.state.reason}{" "}
      <Button variant="outline" size="xs" className="h-6 rounded-full" onClick={answer(naming.save)}>
        Try again
      </Button>
      <Button variant="ghost" size="xs" className="h-6 rounded-full" onClick={answer(naming.cancel)}>
        Keep the old name
      </Button>
    </p>
  );
}
