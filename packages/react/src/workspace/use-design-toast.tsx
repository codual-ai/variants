/** Decides what the toast says after a design is saved as a branch or gets a pull request. */

import { isPullRequestUrl } from "@codual/variants-core/browser";
import { type RefObject, useEffect, useRef, useState } from "react";
import { MAIN_BUTTON_SELECTOR } from "../asks/main-buttons.js";
import type { PullRequest, VariantsSnapshot, VariantsSource } from "../types.js";
import { cn } from "../ui/cn.js";
import { LINK } from "../ui/link.js";
import type { ToastNote } from "../ui/toast.js";

/** A variant just saved as a branch. Undo is offered only while the source says the save can be taken back. */
interface SavedNote {
  readonly kind: "saved";
  readonly variant: string;
  readonly branch: string;
  readonly canUndo: boolean;
  readonly isUndoing: boolean;
}

type Note =
  | SavedNote
  | { readonly kind: "removed" }
  | { readonly kind: "refused"; readonly reason: string }
  | { readonly kind: "opened"; readonly pullRequest: PullRequest };

interface Seen {
  readonly snapshot: VariantsSnapshot;
  readonly note: Note | null;
}

/** The first variant `after` has an entry for that `before` doesn't, with that entry. */
function findNewEntry<Entry>(
  before: Readonly<Record<string, Entry>>,
  after: Readonly<Record<string, Entry>>,
) {
  const variant = Object.keys(after).find((id) => !(id in before));
  const entry = variant === undefined ? undefined : after[variant];
  return variant === undefined || entry === undefined ? undefined : { variant, entry };
}

/** The note after a new snapshot: a pull request opened or a variant saved since the last one, or a branch removed. */
function readNews(note: Note | null, before: VariantsSnapshot, after: VariantsSnapshot): Note | null {
  if (before.screen !== after.screen) return null;
  const opened = findNewEntry(before.pullRequests, after.pullRequests);
  // First: a pull request for a variant not saved yet saves it too, and the pull request is the news.
  if (opened !== undefined) return { kind: "opened", pullRequest: opened.entry };
  const saved = findNewEntry(before.saved, after.saved);
  if (saved !== undefined) {
    const canUndo = after.undoableSave === saved.variant;
    return { kind: "saved", variant: saved.variant, branch: saved.entry, canUndo, isUndoing: false };
  }
  const isRemoved = note?.kind === "saved" && !(note.variant in after.saved);
  return isRemoved ? { kind: "removed" } : note;
}

export interface DesignToast {
  readonly note: ToastNote | null;
  readonly dismiss: () => void;
  /** Puts the keyboard on the main button above the phone, and once more if Undo's answer changes that button. */
  readonly returnFocus: () => void;
}

/**
 * The toast for a design: "Saved as branch", with Undo while the save can be taken back, then "Branch removed" or
 * why Undo was refused; or "Pull request opened", a link, with no Undo. None for what happened before the page
 * opened. `onUndo` is absent when the source can't undo.
 */
export function useDesignToast(
  snapshot: VariantsSnapshot,
  onUndo: VariantsSource["undoUse"],
  root: RefObject<HTMLElement | null>,
): DesignToast {
  const [seen, setSeen] = useState<Seen>({ snapshot, note: null });
  if (seen.snapshot !== snapshot) {
    setSeen({ snapshot, note: readNews(seen.note, seen.snapshot, snapshot) });
  }
  const { note } = seen;
  const isReturningFocus = useRef(false);
  const focusMainButton = () => root.current?.querySelector<HTMLElement>(MAIN_BUTTON_SELECTOR)?.focus();
  useEffect(() => {
    // Still waiting for Undo's answer, which may swap the button the keyboard was put on.
    if (!isReturningFocus.current || note?.kind === "saved") return;
    isReturningFocus.current = false;
    // Undo swapped Copy branch for Save as branch, dropping the keyboard to the page: once, it goes on the new button.
    if (document.activeElement === document.body) focusMainButton();
  });
  const undo = async (saved: SavedNote) => {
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
    note: note && describeNote(note, onUndo && ((saved) => void undo(saved))),
    dismiss: () => setSeen({ snapshot, note: null }),
    returnFocus: () => {
      isReturningFocus.current = true;
      focusMainButton();
    },
  };
}

/** A note as the toast shows it: its words, and Undo where there is something to undo. */
function describeNote(note: Note, onUndo: ((saved: SavedNote) => void) | undefined): ToastNote {
  if (note.kind === "opened") return describeOpened(note.pullRequest);
  if (note.kind === "removed") return { key: note.kind, words: "Branch removed" };
  if (note.kind === "refused") return { key: note.reason, words: note.reason };
  const canUndo = note.canUndo && onUndo !== undefined;
  return {
    key: note.branch,
    words: (
      <>
        ✓ Saved as branch <code className="font-mono opacity-85">{note.branch}</code>
      </>
    ),
    action: canUndo ? { label: "Undo", onClick: () => onUndo(note) } : undefined,
  };
}

/** "✓ Pull request #12 opened ↗", a link to it on GitHub in a new tab that can't reach this page. */
function describeOpened({ number, url }: PullRequest): ToastNote {
  const opened = `Pull request #${number} opened`;
  // Only ever a pull request's own address on GitHub is opened as a link.
  if (!isPullRequestUrl(url)) return { key: url, words: `✓ ${opened}` };
  const linked = (
    <>
      {"✓ "}
      <a href={url} target="_blank" rel="noopener noreferrer" className={cn(LINK, "text-background")}>
        {`${opened} ↗`}
      </a>
    </>
  );
  return { key: url, words: linked };
}
