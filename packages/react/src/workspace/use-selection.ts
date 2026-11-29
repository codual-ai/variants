import type { Platform, Selection } from "@codual/variants-core/browser";
import { useState } from "react";
import { DRAWN_AREA, withDrawnArea } from "../asks/area-ask.js";
import type { PreviewScreen, Rect, VariantDetails } from "../types.js";

type PartSelection = Extract<Selection, { kind: "part" }>;

/** The Selector and what it selected: whether it's on, the part picked, and the area last dragged out. */
export function useSelection() {
  const [isSelecting, setSelecting] = useState(false);
  const [part, setPart] = useState<Selection | null>(null);
  const [drawn, setDrawn] = useState<Rect | null>(null);
  const isDrawn = part?.kind === "part" && part.part === DRAWN_AREA;
  /** Picks a part, or none, and leaves the Selector. */
  const choose = (next: Selection | null) => {
    setPart(next);
    setSelecting(false);
  };
  return {
    isSelecting,
    setSelecting,
    part,
    choose,
    /** Picks the area dragged out on `screen`. */
    draw: (screen: string, frame: Rect) => {
      setDrawn(frame);
      choose({ kind: "part", screen, part: DRAWN_AREA });
    },
    clear: () => setPart(null),
    /** A variant's details with the area dragged out added to its first screen's parts, while it's selected. */
    withDrawn: (details: VariantDetails | undefined, platform: Platform) =>
      withDrawnArea(details, platform, isDrawn ? drawn : null),
  };
}

export type SelectionState = ReturnType<typeof useSelection>;

/** The part selected on `screen`, when it is one of that screen's parts and asks grow from it; else `null`. */
export function shownPart(
  part: Selection | null,
  screen: PreviewScreen | undefined,
  isShownBase: boolean,
): PartSelection | null {
  if (!isShownBase || part?.kind !== "part" || screen === undefined || part.screen !== screen.id) return null;
  return screen.regions.some((region) => region.id === part.part) ? part : null;
}
