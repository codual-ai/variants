import type { KeyboardEvent } from "react";

interface Shortcuts {
  /** S, outside a text box. */
  readonly onSelector: () => void;
  /** Escape, while the Selector is on. */
  readonly onLeaveSelector: () => void;
  /** ⌘K or Ctrl+K. */
  readonly onPicker: () => void;
}

const TYPING = "input, textarea, select, [contenteditable]";

/** The workspace's keyboard shortcuts, for its root element, so they only act while focus is inside it. */
export function shortcutsHandler(shortcuts: Shortcuts) {
  return (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (key === "k" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      shortcuts.onPicker();
      return;
    }
    if (event.defaultPrevented) return;
    if (key === "escape") {
      shortcuts.onLeaveSelector();
      return;
    }
    const isTyping = event.target instanceof Element && event.target.closest(TYPING) !== null;
    if (key === "s" && !isTyping && !event.metaKey && !event.ctrlKey && !event.altKey) shortcuts.onSelector();
  };
}
