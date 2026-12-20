import { type RefObject, useEffect } from "react";
import { shortcutsHandler } from "./shortcuts.js";
import { roundmatesOf } from "./siblings.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/**
 * The workspace's shortcuts, listened for on the whole page so they work before anything has focus: S for the
 * Selector, Escape, which leaves Compare first and dismisses the toast when nothing else is left to leave, ⌘K for the screen picker, and [ ] through the round on the phone, but for
 * the Selector and [ ] while comparing, which leaves the phone as it is.
 */
export function useWorkspaceShortcuts(
  { view, asks, snapshot, selector, compare, isFinding, preview }: WorkspaceModel,
  root: RefObject<HTMLElement | null>,
  { onPicker, onDismissToast }: { readonly onPicker: () => void; readonly onDismissToast: () => void },
) {
  const shownId = view?.shown.id;
  const roundmates = shownId === undefined ? [] : roundmatesOf(asks, snapshot.tree, shownId);
  const onKeyDown = shortcutsHandler({
    root: () => root.current,
    onSelector: () =>
      !isFinding &&
      !compare.isOn &&
      view?.isFromShown === true &&
      selector.setSelecting(!selector.isSelecting),
    onEscape: () => {
      if (compare.isOn && !isFinding) compare.leave();
      else if (selector.isSelecting) selector.setSelecting(false);
      else if (selector.part !== null) selector.clear();
      else onDismissToast();
    },
    onPicker,
    onStep: (step) => {
      const next = shownId === undefined ? undefined : roundmates[roundmates.indexOf(shownId) + step];
      if (next !== undefined && !compare.isOn) preview(next);
    },
  });
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);
}
