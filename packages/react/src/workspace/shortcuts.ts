interface Shortcuts {
  /** S, outside a text box. */
  readonly onSelector: () => void;
  /** Escape: leaves the Selector, or clears the selected part. */
  readonly onEscape: () => void;
  /** ⌘K or Ctrl+K. */
  readonly onPicker: () => void;
  /** [ and ], outside a text box: the variant before or after the one on the phone, in its round. */
  readonly onStep: (step: -1 | 1) => void;
}

const TYPING = "input, textarea, select, [contenteditable]";
const STEPS: Readonly<Record<string, -1 | 1>> = { "[": -1, "]": 1 };

/** The parts of a key press the shortcuts read, from the DOM or from React. */
type KeyPress = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "target" | "defaultPrevented" | "preventDefault"
>;

/** The workspace's keyboard shortcuts, listened for on the whole page so they work before anything has focus. */
export function shortcutsHandler(shortcuts: Shortcuts) {
  return (event: KeyPress) => {
    const key = event.key.toLowerCase();
    if (key === "k" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      shortcuts.onPicker();
      return;
    }
    if (event.defaultPrevented) return;
    if (key === "escape") {
      shortcuts.onEscape();
      return;
    }
    const isTyping = event.target instanceof Element && event.target.closest(TYPING) !== null;
    if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === "s") shortcuts.onSelector();
    const step = STEPS[key];
    if (step !== undefined) {
      event.preventDefault();
      shortcuts.onStep(step);
    }
  };
}
