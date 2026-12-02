import { useState } from "react";
import type { AskMode } from "../types.js";
import { useAskDraft } from "./ask-draft.js";
import { useAskReferences } from "./references.js";

const DEFAULT_COUNT = 3;

/** What the ask box holds between asks: the draft, its references, Explore or Refine, and how many to make. */
export function useAskBox() {
  const draft = useAskDraft();
  const references = useAskReferences();
  const [chosenMode, setChosenMode] = useState<AskMode>("explore");
  const [count, setCount] = useState(DEFAULT_COUNT);
  return {
    draft,
    references,
    chosenMode,
    count,
    setCount,
    /** Switching to Refine drops a starter ask, which only explores, so what the box shows is what it sends. */
    changeMode: (mode: AskMode) => {
      if (mode === "refine" && draft.preset !== null) draft.unfill();
      setChosenMode(mode);
    },
  };
}

export type AskBox = ReturnType<typeof useAskBox>;
