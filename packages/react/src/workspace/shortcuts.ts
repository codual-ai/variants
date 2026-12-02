import { WORKSPACE_LAYER_SELECTOR } from "../ui/layer.js";

interface Shortcuts {
  /** S, outside a text box. */
  readonly onSelector: () => void;
  /** Escape: leaves Compare or the Selector, clears the selected part, or else dismisses the toast. */
  readonly onEscape: () => void;
  /** ⌘K or Ctrl+K. */
  readonly onPicker: () => void;
  /** [ and ], outside a text box: the variant before or after the one on the phone, in its round. */
  readonly onStep: (step: -1 | 1) => void;
  /** The workspace on the page; key presses inside another part of the host page are that part's. */
  readonly root: () => Element | null;
}

const TYPING = "input, textarea, select, [contenteditable]";
const STEPS: Readonly<Record<string, -1 | 1>> = { "[": -1, "]": 1 };

/** The parts of a key press the shortcuts read, from the DOM or from React. */
type KeyPress = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "target" | "defaultPrevented" | "preventDefault"
>;

/**
 * The workspace's keyboard shortcuts, listened for on the whole page so they work before anything has focus. A key
 * press something else already handled, or one inside another part of the host page, is left alone.
 */
export function shortcutsHandler(shortcuts: Shortcuts) {
  return (event: KeyPress) => {
    if (event.defaultPrevented || !isForWorkspace(event.target, shortcuts.root())) return;
    const key = event.key.toLowerCase();
    if (key === "k" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      shortcuts.onPicker();
      return;
    }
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

/** Whether a key press is the workspace's: made inside it or a layer it opened, or with nothing focused. */
function isForWorkspace(target: EventTarget | null, root: Element | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target === document.body || target === document.documentElement) return true;
  return root?.contains(target) === true || target.closest(WORKSPACE_LAYER_SELECTOR) !== null;
}
