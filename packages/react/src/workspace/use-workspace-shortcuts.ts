import { type RefObject, useEffect } from "react";
import { shortcutsHandler } from "./shortcuts.js";
import { roundmatesOf } from "./siblings.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/**
 * The workspace's shortcuts, listened for on the whole page so they work before anything has focus: S for the
 * Selector on the base, Escape, ⌘K for the screen picker, and [ ] through the round on the phone.
 */
export function useWorkspaceShortcuts(
  { view, asks, snapshot, selector, isFinding, preview }: WorkspaceModel,
  root: RefObject<HTMLElement | null>,
  onPicker: () => void,
) {
  const shownId = view?.shown.id;
  const roundmates = shownId === undefined ? [] : roundmatesOf(asks, snapshot.tree, shownId);
  const onKeyDown = shortcutsHandler({
    root: () => root.current,
    onSelector: () => !isFinding && view?.isShownBase === true && selector.setSelecting((on) => !on),
    onEscape: () => (selector.isSelecting ? selector.setSelecting(false) : selector.clear()),
    onPicker,
    onStep: (step) => {
      const next = shownId === undefined ? undefined : roundmates[roundmates.indexOf(shownId) + step];
      if (next !== undefined) preview(next);
    },
  });
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);
}
