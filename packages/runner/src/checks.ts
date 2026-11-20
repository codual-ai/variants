import type { Keep } from "@variance/core";
import {
  type CodeSpan,
  checkKeep,
  differingChoices,
  isNearCopy,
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
}

/** Why the candidate can't be accepted, as reasons an agent can act on; empty when it passes every check. */
export function variantProblems(check: VariantCheck): string[] {
  const { keep, base, candidate } = check;
  const problems = checkKeep(keep, base, candidate).map(
    (violation) => `Keep holds ${ASPECT_NAMES[violation.aspect]}, but ${violation.reasons.join("; ")}.`,
  );
  if (check.part !== undefined) {
    const outside = outsideSelectionChanged(base, candidate, check.part);
    if (outside.changed) {
      problems.push(`Only the selected part may change, but ${outside.reasons.join("; ")}.`);
    }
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
