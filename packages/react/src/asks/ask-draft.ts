import { useState } from "react";
import type { Suggestion } from "../types.js";

/** Everything the box holds, to put back as it was. */
export interface DraftContents {
  readonly text: string;
  readonly preset: Suggestion | null;
  /** What was typed before the starter ask was filled in, which removing it puts back. */
  readonly typed: string;
}

export interface AskDraft {
  readonly text: string;
  readonly setText: (text: string) => void;
  /** The starter ask filled in, until it is removed or sent. */
  readonly preset: Suggestion | null;
  /** Fills in a starter ask, keeping what was typed to put back if it is removed. */
  readonly fill: (preset: Suggestion) => void;
  /** Removes the starter ask, putting back what was typed before. */
  readonly unfill: () => void;
  /** Empties the box once an ask is sent. */
  readonly clear: () => void;
  readonly contents: DraftContents;
  /** Puts back what the box held, as when an edit is cancelled. */
  readonly restore: (contents: DraftContents) => void;
}

/** What is in the ask box: the typed words, or a starter ask filled in, which only sending starts. */
export function useAskDraft(): AskDraft {
  const [text, setText] = useState("");
  const [preset, setPreset] = useState<Suggestion | null>(null);
  const [typed, setTyped] = useState("");
  return {
    text,
    setText,
    preset,
    fill: (next) => {
      if (preset === null) setTyped(text);
      setPreset(next);
      setText(next.text);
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
