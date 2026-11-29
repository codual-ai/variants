import type { Keep } from "@codual/variants-core/browser";
import { useState } from "react";
import { QUICK_ASKS, type QuickAsk } from "../fixed.js";
import type { Suggestion } from "../types.js";

/**
 * A chip's ask, filled into the box: its words, what it keeps for this ask alone, and its name on the tag. A quick
 * ask's words stay on the tag, leaving the box for an optional note.
 */
export interface AskPreset {
  readonly label: string;
  readonly text: string;
  readonly fixed: Keep;
  readonly quickAsk: QuickAsk | null;
}

export const quickPreset = (quickAsk: QuickAsk): AskPreset => ({
  label: QUICK_ASKS[quickAsk].text,
  text: QUICK_ASKS[quickAsk].text,
  fixed: QUICK_ASKS[quickAsk].fixed,
  quickAsk,
});

export const suggestionPreset = (suggestion: Suggestion): AskPreset => ({
  label: suggestion.text,
  text: suggestion.text,
  fixed: suggestion.fixed,
  quickAsk: null,
});

/** Everything the box holds, to put back as it was. */
export interface DraftContents {
  readonly text: string;
  readonly preset: AskPreset | null;
  /** What was typed before the chip was filled in, which removing it puts back. */
  readonly typed: string;
}

export interface AskDraft {
  readonly text: string;
  readonly setText: (text: string) => void;
  /** The chip filled in, until it is removed or sent. */
  readonly preset: AskPreset | null;
  /** Fills in a chip's ask, keeping what was typed to put back if it is removed; a quick ask keeps it as its note. */
  readonly fill: (preset: AskPreset) => void;
  /** Removes the chip's ask, putting back what was typed before. */
  readonly unfill: () => void;
  /** Empties the box once an ask is sent. */
  readonly clear: () => void;
  readonly contents: DraftContents;
  /** Puts back what the box held, as when an edit is cancelled. */
  readonly restore: (contents: DraftContents) => void;
}

/** What is in the ask box: the typed words, or a chip's ask filled in, which only sending starts. */
export function useAskDraft(): AskDraft {
  const [text, setText] = useState("");
  const [preset, setPreset] = useState<AskPreset | null>(null);
  const [typed, setTyped] = useState("");
  return {
    text,
    setText,
    preset,
    fill: (next) => {
      if (preset === null) setTyped(text);
      setPreset(next);
      if (next.quickAsk === null) setText(next.text);
    },
    unfill: () => {
      setPreset(null);
      setText(typed);
    },
    clear: () => {
      setPreset(null);
      setText("");
      setTyped("");
    },
    contents: { text, preset, typed },
    restore: (contents) => {
      setPreset(contents.preset);
      setText(contents.text);
      setTyped(contents.typed);
    },
  };
}

/** The words a quick ask sends: its name, then the note typed with it, if any. */
export const quickAskText = (preset: AskPreset, note: string) =>
  note === "" ? preset.text : `${preset.text}. ${note}`;

/** What follows a quick ask's name in the words it sent: ". " before a note, or a line break before more. */
const AFTER_NAME = /^(\. |\s+)/;

/** What was sent with a quick ask besides its name, read back from the words it sent; "" when nothing was. */
export function quickAskNote(preset: AskPreset, sent: string): string {
  if (!sent.startsWith(preset.text)) return sent;
  return sent.slice(preset.text.length).replace(AFTER_NAME, "");
}
