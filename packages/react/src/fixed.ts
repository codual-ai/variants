import type { Aspect, Keep, Selection } from "@variance/core/browser";

interface AspectWords {
  /** Its name in the Fixed control, such as "Colors & type". */
  readonly label: string;
  /** What it holds, worded for what is selected. */
  readonly description: (scope: Selection["kind"]) => string;
  /** How a finished ask's receipt says it, such as "colors". */
  readonly receipt: string;
}

const SCOPE_NAMES: Readonly<Record<Selection["kind"], string>> = {
  screen: "screen",
  part: "section",
  flow: "flow",
};

/** Each aspect a variant can change, in the order the workspace lists them. */
export const ASPECT_ORDER = [
  "concept",
  "layout",
  "look",
  "text",
  "journey",
] as const satisfies readonly Aspect[];

export const ASPECTS: Readonly<Record<Aspect, AspectWords>> = {
  concept: {
    label: "Design direction",
    description: (scope) => `The design approach for this ${SCOPE_NAMES[scope]}`,
    receipt: "design direction",
  },
  layout: { label: "Layout", description: () => "Structure, order and spacing", receipt: "layout" },
  look: { label: "Colors & type", description: () => "Colors, fonts, type styles, radii", receipt: "colors" },
  text: { label: "Text", description: () => "Any wording", receipt: "text" },
  journey: { label: "User journey", description: () => "Screens and steps in a flow", receipt: "journey" },
};

/** The quick asks on the selected variant: Explore asks with a preset for what stays fixed. */
export type QuickAsk = "new-concepts" | "new-designs";

export const QUICK_ASKS: Readonly<Record<QuickAsk, { readonly text: string; readonly fixed: Keep }>> = {
  "new-concepts": {
    text: "Design directions",
    fixed: { concept: false, layout: false, look: true, text: false, journey: true },
  },
  "new-designs": {
    text: "More like this",
    fixed: { concept: true, layout: false, look: false, text: true, journey: true },
  },
};

export function fixedAspects(fixed: Keep): readonly Aspect[] {
  return ASPECT_ORDER.filter((aspect) => fixed[aspect]);
}

export function freeAspects(fixed: Keep): readonly Aspect[] {
  return ASPECT_ORDER.filter((aspect) => !fixed[aspect]);
}
