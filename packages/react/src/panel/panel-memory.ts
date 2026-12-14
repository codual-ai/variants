import { useState } from "react";
import type { PanelView } from "../tree/rounds-view.js";

/**
 * What the panel remembers while the workspace is open: the variants shown on the phone in this visit, the latest
 * last, and whether it shows the variants or the thread. Kept with the model, so a moment with no tree, when the
 * panel shows nothing, doesn't lose it.
 */
export function usePanelMemory(shownId: string | undefined) {
  const [visited, setVisited] = useState<readonly string[]>([]);
  const [view, setView] = useState<PanelView>("variants");
  if (shownId !== undefined && visited.at(-1) !== shownId)
    setVisited([...visited.filter((id) => id !== shownId), shownId]);
  return { visited, view, setView };
}
