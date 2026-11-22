import type { Keep } from "@variance/core";
import {
  type CodeSpan,
  changedAspects,
  checkKeep,
  differingChoices,
  isNearCopy,
  layoutUnavailable,
  MIN_DIFFERING_CHOICES,
  outsideSelectionChanged,
  type ScreenFacts,
} from "@variance/fingerprint";
import { ASPECT_NAMES } from "./aspect-names.js";

export interface VariantCheck {
  keep: Keep;
  base: ScreenFacts;
  candidate: ScreenFacts;
  /** Variants already accepted in this run, which the candidate must not copy. */
  earlier: readonly { label: string; facts: ScreenFacts }[];
  /** For a part selection, the part's span in the base: everything outside it must stay as it is. */
  part?: CodeSpan | undefined;
  /** A refine makes one change the ask describes, so it only has to change something, not differ in 2 choices. */
  isRefine: boolean;
}

const UNCHANGED = "It is the same as the variant it refines; make the change the ask describes.";

/** Why the candidate can't be accepted, as reasons an agent can act on; empty when it passes every check. */
export function variantProblems(check: VariantCheck): string[] {
  const { keep, base, candidate } = check;
  const problems = checkKeep(keep, base, candidate).map(
    (violation) => `Keep holds ${ASPECT_NAMES[violation.aspect]}, but ${violation.reasons.join("; ")}.`,
  );
  if (check.part !== undefined) {
    // A part comes from a layout that was read, so a variant whose layout can't be read can't be shown to keep the rest.
    const outside = layoutUnavailable(base, candidate)
      ? {
          changed: true,
          reasons: ["Variance couldn't read the variant's layout to check the rest of the screen"],
        }
      : outsideSelectionChanged(base, candidate, check.part);
    if (outside.changed) {
      problems.push(`Only the selected part may change, but ${outside.reasons.join("; ")}.`);
    }
  }
  if (check.isRefine) {
    if (changedAspects(base, candidate).size === 0) problems.push(UNCHANGED);
    return problems;
  }
  if (isNearCopy(base, candidate, keep)) problems.push(tooClose("the app as it is", base, candidate, keep));
  for (const { label, facts } of check.earlier) {
    if (isNearCopy(facts, candidate, keep)) problems.push(tooClose(`"${label}"`, facts, candidate, keep));
  }
  return problems;
}

function tooClose(other: string, facts: ScreenFacts, candidate: ScreenFacts, keep: Keep): string {
  const choices = differingChoices(facts, candidate, keep);
  const differing = choices.length === 0 ? "no choices" : choices.join(", ");
  return `It is too close to ${other}: it differs only in ${differing}; change at least ${MIN_DIFFERING_CHOICES} choices.`;
}
