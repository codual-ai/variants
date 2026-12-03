import { type RefObject, useEffect, useRef, useState } from "react";
import { MAIN_BUTTON_SELECTOR } from "../asks/main-buttons.js";
import type { VariantsSnapshot, VariantsSource } from "../types.js";
import type { ToastNote } from "../ui/toast.js";

/** What the toast is about: a variant just saved as a branch, which Undo removes, or how that Undo went. */
type Note =
  | {
      readonly kind: "saved";
      readonly variant: string;
      readonly branch: string;
      /** Whether the source says the save can still be taken back. */
      readonly canUndo: boolean;
      readonly isUndoing: boolean;
    }
  | { readonly kind: "removed" }
  | { readonly kind: "refused"; readonly reason: string };

interface Seen {
  readonly snapshot: VariantsSnapshot;
  readonly note: Note | null;
}

/** The note after a new snapshot: a variant saved since the last one, or the noted one's branch removed. */
function noteAfter(note: Note | null, before: VariantsSnapshot, after: VariantsSnapshot): Note | null {
  if (before.screen !== after.screen) return null;
  const added = Object.entries(after.saved).find(([variant]) => !(variant in before.saved));
  if (added !== undefined) {
    const [variant, branch] = added;
    return { kind: "saved", variant, branch, canUndo: after.undoableSave === variant, isUndoing: false };
  }
  const isRemoved = note?.kind === "saved" && !(note.variant in after.saved);
  return isRemoved ? { kind: "removed" } : note;
}

export interface SavedToast {
  readonly note: ToastNote | null;
  readonly dismiss: () => void;
  /** Puts the keyboard on Save as branch or Copy branch, and once more if Undo's answer changes that button. */
  readonly returnFocus: () => void;
}

/**
 * The toast for a variant just saved as a branch, with Undo while it shows; none for one saved before the page
 * opened. Then "Branch removed", or why Undo was refused. `onUndo` is absent when the source can't undo.
 */
export function useSavedToast(
  snapshot: VariantsSnapshot,
  onUndo: VariantsSource["undoUse"],
  root: RefObject<HTMLElement | null>,
): SavedToast {
  const [seen, setSeen] = useState<Seen>({ snapshot, note: null });
  if (seen.snapshot !== snapshot) {
    setSeen({ snapshot, note: noteAfter(seen.note, seen.snapshot, snapshot) });
  }
  const { note } = seen;
  const isReturningFocus = useRef(false);
  const focusSaveButton = () => root.current?.querySelector<HTMLElement>(MAIN_BUTTON_SELECTOR)?.focus();
  useEffect(() => {
    // Still waiting for Undo's answer, which may swap the button the keyboard was put on.
    if (!isReturningFocus.current || note?.kind === "saved") return;
    isReturningFocus.current = false;
    // Undo swapped Copy branch for Save as branch, dropping the keyboard to the page: once, it goes on the new button.
    if (document.activeElement === document.body) focusSaveButton();
  });
  const undo = async (saved: Extract<Note, { kind: "saved" }>) => {
    // One Undo at a time: a second press while the first is on its way would only be refused.
    if (saved.isUndoing) return;
    const undoing = { ...saved, isUndoing: true };
    setSeen({ snapshot, note: undoing });
    const said = await onUndo?.(saved.variant);
    if (said === undefined || said.ok) return;
    setSeen((now) =>
      now.note === undoing ? { ...now, note: { kind: "refused", reason: said.reason } } : now,
    );
  };
  return {
    note: note && shown(note, onUndo && ((saved) => void undo(saved))),
    dismiss: () => setSeen({ snapshot, note: null }),
    returnFocus: () => {
      isReturningFocus.current = true;
      focusSaveButton();
    },
  };
}

function shown(
  note: Note,
  onUndo: ((saved: Extract<Note, { kind: "saved" }>) => void) | undefined,
): ToastNote {
  if (note.kind === "removed") return { key: note.kind, words: "Branch removed" };
  if (note.kind === "refused") return { key: note.reason, words: note.reason };
  return {
    key: note.branch,
    words: (
      <>
        ✓ Saved as branch <code className="font-mono opacity-85">{note.branch}</code>
      </>
    ),
    action: note.canUndo && onUndo ? { label: "Undo", onClick: () => onUndo(note) } : undefined,
  };
}
