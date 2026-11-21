import type { Aspect, Keep } from "@variance/core/browser";

interface AspectWords {
  /** Its name in the Fixed control, such as "Colors & type". */
  readonly label: string;
  readonly description: string;
  /** How a finished ask's receipt says it, such as "colors". */
  readonly receipt: string;
}

/** Each aspect a variant can change, in the order the workspace lists them. */
export const ASPECT_ORDER = ["layout", "look", "text", "journey"] as const satisfies readonly Aspect[];

export const ASPECTS: Readonly<Record<Aspect, AspectWords>> = {
  layout: { label: "Layout", description: "Structure, order and spacing", receipt: "layout" },
  look: { label: "Colors & type", description: "Colors, fonts, type styles, radii", receipt: "colors" },
  text: { label: "Text", description: "Any wording", receipt: "text" },
  journey: { label: "User journey", description: "Screens and steps in a flow", receipt: "journey" },
};

/** Stay on brand: colors and type, text and the user journey are fixed, and the layout is free. */
export const DEFAULT_FIXED: Keep = { layout: false, look: true, text: true, journey: true };

/** The quick asks on the selected variant: Explore asks with a preset for what stays fixed. */
export type QuickAsk = "new-looks" | "new-layouts" | "new-journeys";

export const QUICK_ASKS: Readonly<Record<QuickAsk, { readonly text: string; readonly fixed: Keep }>> = {
  "new-looks": {
    text: "Same layout, new looks",
    fixed: { layout: true, look: false, text: true, journey: true },
  },
  "new-layouts": {
    text: "Same look, new layouts",
    fixed: { layout: false, look: true, text: true, journey: true },
  },
  "new-journeys": {
    text: "Same look, new journeys",
    fixed: { layout: true, look: true, text: false, journey: false },
  },
};

export function fixedAspects(fixed: Keep): readonly Aspect[] {
  return ASPECT_ORDER.filter((aspect) => fixed[aspect]);
}

export function freeAspects(fixed: Keep): readonly Aspect[] {
  return ASPECT_ORDER.filter((aspect) => !fixed[aspect]);
}
