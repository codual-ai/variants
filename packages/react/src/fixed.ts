import type { Aspect, Keep, Selection } from "@codual/variants-core/browser";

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
  layout: { label: "Layout", description: () => "What goes where, and the spacing", receipt: "layout" },
  look: {
    label: "Colors & type",
    description: () => "Colors, fonts and corners",
    receipt: "colors and type",
  },
  text: { label: "Text", description: () => "All the words on screen", receipt: "text" },
  journey: {
    label: "User journey",
    description: () => "Where buttons lead, and the steps",
    receipt: "journey",
  },
};

/** The quick asks on the selected variant: Explore asks with a preset for what stays fixed. */
export type QuickAsk = "new-concepts" | "new-designs";

interface QuickAskWords {
  /** Its name on the chip, and the ask sent. */
  readonly text: string;
  /** What it makes, in a few words, such as "New design directions". */
  readonly makes: string;
  readonly fixed: Keep;
}

export const QUICK_ASKS: Readonly<Record<QuickAsk, QuickAskWords>> = {
  "new-concepts": {
    text: "Design directions",
    makes: "New design directions",
    fixed: { concept: false, layout: false, look: true, text: false, journey: true },
  },
  "new-designs": {
    text: "More like this",
    makes: "New designs in the same direction",
    fixed: { concept: true, layout: false, look: false, text: true, journey: true },
  },
};

export function fixedAspects(fixed: Keep): readonly Aspect[] {
  return ASPECT_ORDER.filter((aspect) => fixed[aspect]);
}

/** What Fixed holds, by name, such as ["Colors & type", "Text"]. */
export function fixedLabels(fixed: Keep): readonly string[] {
  return fixedAspects(fixed).map((aspect) => ASPECTS[aspect].label);
}
