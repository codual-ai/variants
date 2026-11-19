import { setDifference, swapReasons } from "./changes.js";
import type { JourneyFacts } from "./facts.js";

/**
 * Why the user journey changed: the flow's screens and the places the user's actions lead, each as a set, so a
 * second button to the same place is not a new journey.
 */
export function journeyReasons(base: JourneyFacts, variant: JourneyFacts): string[] {
  const screens = setDifference(base.screens, variant.screens);
  const targets = setDifference(base.actions.map(targetOf), variant.actions.map(targetOf));
  return [
    ...swapReasons("journey:", screens.removed, screens.added, (screen) => `screen ${screen}`),
    ...swapReasons("journey:", targets.removed, targets.added, (target) => `an action to ${target}`),
  ];
}

const targetOf = (action: JourneyFacts["actions"][number]) => action.target;
