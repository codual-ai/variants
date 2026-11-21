import type { Aspect, Keep } from "@variance/core/browser";

export const ASPECTS = ["layout", "look", "text", "journey"] as const satisfies readonly Aspect[];

export const ASPECT_LABELS: Readonly<Record<Aspect, string>> = {
  layout: "Layout",
  look: "Colors & type",
  text: "Text",
  journey: "User journey",
};

export const ASPECT_DESCRIPTIONS: Readonly<Record<Aspect, string>> = {
  layout: "Structure, order and spacing",
  look: "Colors, fonts, type styles, radii",
  text: "Any wording",
  journey: "Screens and steps in a flow",
};

/** Stay on brand: colors and type, text and the user journey are kept, and the layout is free. */
export const DEFAULT_KEEP: Keep = { layout: false, look: true, text: true, journey: true };

/** The quick asks on the selected variant, each a preset for Keep. */
export type Refinement = "new-looks" | "new-layouts" | "new-journeys";

export const REFINEMENT_KEEP: Readonly<Record<Refinement, Keep>> = {
  "new-looks": { layout: true, look: false, text: true, journey: true },
  "new-layouts": { layout: false, look: true, text: true, journey: true },
  "new-journeys": { layout: true, look: true, text: false, journey: false },
};

export const REFINEMENT_ASKS: Readonly<Record<Refinement, string>> = {
  "new-looks": "Same layout, new looks",
  "new-layouts": "Same look, new layouts",
  "new-journeys": "Same look, new journeys",
};

export function keptAspects(keep: Keep): readonly Aspect[] {
  return ASPECTS.filter((aspect) => keep[aspect]);
}

export function freeAspects(keep: Keep): readonly Aspect[] {
  return ASPECTS.filter((aspect) => !keep[aspect]);
}
