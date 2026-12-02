import type { Aspect, Keep, Selection } from "@codual/variants-core/browser";

interface AspectWords {
  /** Its name in the lock settings, such as "Colors & type". */
  readonly label: string;
  /** What it holds, worded for what is selected. */
  readonly description: (scope: Selection["kind"]) => string;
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
  },
  layout: { label: "Layout", description: () => "What goes where, and the spacing" },
  look: {
    label: "Colors & type",
    description: () => "Colors, fonts and corners",
  },
  text: { label: "Text", description: () => "All the words on screen" },
  journey: {
    label: "User journey",
    description: () => "Where buttons lead, and the steps",
  },
};

/** The chips asks were once made with, which saved rounds still carry. */
export type ChipAsk = "new-concepts" | "new-designs";

/** An ask made with one click: one of those chips, or Redo, another take on a variant. */
export type QuickAsk = ChipAsk | "redo";

/** Each quick ask's name, which titles its rounds. */
export const QUICK_ASK_NAMES: Readonly<Record<QuickAsk, string>> = {
  "new-concepts": "Design directions",
  "new-designs": "More like this",
  redo: "Redo",
};

function fixedAspects(fixed: Keep): readonly Aspect[] {
  return ASPECT_ORDER.filter((aspect) => fixed[aspect]);
}

/** What Fixed holds, by name, such as ["Colors & type", "Text"]. */
export function fixedLabels(fixed: Keep): readonly string[] {
  return fixedAspects(fixed).map((aspect) => ASPECTS[aspect].label);
}
