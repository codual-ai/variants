import type { Platform, Selection } from "@codual/variants-core/browser";
import { useState } from "react";
import { DRAWN_AREA, withDrawnArea } from "../asks/area-ask.js";
import type { PreviewScreen, Rect, VariantDetails } from "../types.js";

type PartSelection = Extract<Selection, { kind: "part" }>;

/** A part picked on a variant, or an area dragged out on it. */
export interface SelectedPart {
  readonly variant: string;
  readonly selection: PartSelection;
  /** Where the area is; `null` for a part. */
  readonly drawn: Rect | null;
}

/** The Selector and what it selected: whether it's on, and the part picked or area last dragged out. */
export function useSelection() {
  const [isSelecting, setIsSelecting] = useState(false);
  const [part, setPart] = useState<SelectedPart | null>(null);
  /** Picks a part, or none, and leaves the Selector. */
  const restore = (next: SelectedPart | null) => {
    setPart(next);
    setIsSelecting(false);
  };
  return {
    isSelecting,
    /** Turns the Selector on or off. Turning it on lets go of what was selected, to start afresh. */
    setSelecting: (isOn: boolean) => {
      setIsSelecting(isOn);
      if (isOn) setPart(null);
    },
    part,
    restore,
    /** Picks a part of `variant`; anything else picks none. */
    choose: (variant: string, next: Selection | null) =>
      restore(next?.kind === "part" ? { variant, selection: next, drawn: null } : null),
    /** Picks the area dragged out on `screen` of `variant`. */
    draw: (variant: string, screen: string, drawn: Rect) =>
      restore({ variant, selection: { kind: "part", screen, part: DRAWN_AREA }, drawn }),
    clear: () => setPart(null),
    /** A variant's details with the area dragged out added to its first screen's parts, while it's selected. */
    withDrawn: (details: VariantDetails | undefined, platform: Platform) =>
      withDrawnArea(details, platform, part?.drawn ?? null),
    /** The part selected on `screen` of `variant`, when it's one of that screen's; else `null`. */
    partOn: (variant: string, screen: PreviewScreen | undefined): PartSelection | null => {
      if (part?.variant !== variant || part.selection.screen !== screen?.id) return null;
      return screen.regions.some((region) => region.id === part.selection.part) ? part.selection : null;
    },
  };
}

export type SelectionState = ReturnType<typeof useSelection>;
