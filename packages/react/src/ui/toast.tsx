import { X } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { FOCUS_RING } from "./button.js";
import { cn } from "./cn.js";

/** How long a toast stays when nobody points at it or focuses it. */
export const TOAST_MS = 8000;

/** What a toast says, with at most one thing to do about it. */
export interface ToastNote {
  /** Tells this note from the one before, so its time starts over. */
  readonly key: string;
  readonly words: ReactNode;
  /** A button beside the words, such as Undo; absent for words alone. */
  readonly action?: { readonly label: string; readonly onClick: () => void } | undefined;
}

interface ToastProps {
  /** The note showing; `null` when there is none. */
  readonly note: ToastNote | null;
  readonly onDismiss: () => void;
  /** Puts the keyboard back where it makes sense, as a button here is used while the keyboard is on the toast. */
  readonly onReturnFocus: () => void;
}

const BUTTON = `shrink-0 cursor-pointer rounded-md ${FOCUS_RING}`;

/**
 * A short note in the bottom right corner about something that just happened. Its words sit in one live region
 * that stays on the page, so each note is read out politely. It never takes the keyboard, and leaves after
 * `TOAST_MS`, on ✕ or on Escape pressed inside it; the time starts again once the pointer and the keyboard have left.
 */
export function Toast({ note, onDismiss, onReturnFocus }: ToastProps) {
  const [isPointedAt, setPointedAt] = useState(false);
  const [isFocused, setFocused] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(onDismiss);
  const key = note?.key;
  const isHeld = isPointedAt || isFocused;
  useEffect(() => {
    if (key === undefined || isHeld) return;
    const timer = setTimeout(dismiss, TOAST_MS);
    return () => clearTimeout(timer);
  }, [key, isHeld]);
  /** Does what a button or Escape here asks, with the keyboard moved off the toast first when it was on it. */
  const press = (act: () => void) => {
    if (container.current?.contains(document.activeElement) === true) onReturnFocus();
    act();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape inside the toast, on its buttons, dismisses it.
    <div
      ref={container}
      onPointerEnter={() => setPointedAt(true)}
      onPointerLeave={() => setPointedAt(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || note === null) return;
        // The workspace's own Escape would clear something else as well.
        event.stopPropagation();
        press(onDismiss);
      }}
      className={cn(
        "fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-lg text-variants-meta",
        note !== null && "bg-foreground py-2 pr-2 pl-3.5 text-background shadow-variants-sm",
      )}
    >
      {/* Not role="status", which is the same to a screen reader: the page's other status lines stay the only ones. */}
      <span aria-live="polite" aria-atomic="true" className="wrap-anywhere">
        {note?.words}
      </span>
      {note?.action !== undefined && (
        <button
          type="button"
          onClick={() => press(note.action?.onClick ?? onDismiss)}
          className={cn(BUTTON, "h-6 border border-background/40 px-2")}
        >
          {note.action.label}
        </button>
      )}
      {note !== null && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => press(onDismiss)}
          className={cn(BUTTON, "grid size-6 place-items-center")}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      )}
    </div>
  );
}
