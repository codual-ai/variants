import type { Aspect } from "@codual/variants-core";

/** Each Keep aspect as the toolbar names it. */
export const ASPECT_NAMES: Readonly<Record<Aspect, string>> = {
  concept: "Design direction",
  layout: "Layout",
  look: "Colors & type",
  text: "Text",
  journey: "User journey",
};
