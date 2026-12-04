import { DESIGN_ASPECTS, type DesignAspect, type Keep } from "@codual/variants-core";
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
  sectionsOf,
} from "@codual/variants-fingerprint";
import { ASPECT_NAMES } from "./aspect-names.js";
import type { RunRequest } from "./run-schema.js";

export interface VariantCheck {
  keep: Keep;
  base: ScreenFacts;
  candidate: ScreenFacts;
  /** Variants already accepted in this run, which the candidate must not copy. */
  earlier: readonly { label: string; facts: ScreenFacts }[];
  /** For a part selection, the part's span in the base: everything outside it must stay as it is. */
  part?: CodeSpan | undefined;
  /**
   * A refine makes one change the ask describes, so it only has to change something, not differ in 2 choices; a fix
   * keeps the design, so it only has to keep what's fixed.
   */
  mode: RunRequest["mode"];
}

const UNCHANGED = "It is the same as the variant it refines; make the change the ask describes.";

/** Why the candidate can't be accepted, as reasons an agent can act on; empty when it passes every check. */
export function variantProblems(check: VariantCheck): string[] {
  const { keep, base, candidate } = check;
  const problems = checkKeep(keep, base, candidate).map(
    (violation) =>
      `${ASPECT_NAMES[violation.aspect]} is fixed, but this variant changes it: ${violation.reasons.join("; ")}. Change it back.`,
  );
  if (check.part !== undefined) {
    // A part comes from a layout that was read, so a variant whose layout can't be read can't be shown to keep the rest.
    const outside = layoutUnavailable(base, candidate)
      ? {
          changed: true,
          reasons: [
            "Codual can't read this variant's layout yet, so it couldn't check the rest of the screen",
          ],
        }
      : outsideSelectionChanged(base, candidate, check.part);
    if (outside.changed) {
      problems.push(`Only the selected part may change, but ${outside.reasons.join("; ")}.`);
    }
  }
  if (check.mode === "fix") return problems;
  if (check.mode === "refine") {
    if (changedAspects(base, candidate).size === 0) problems.push(UNCHANGED);
    return problems;
  }
  const isPart = check.part !== undefined;
  if (isNearCopy(base, candidate, keep)) {
    problems.push(tooClose("the variant it started from", base, candidate, keep, isPart));
  }
  for (const { label, facts } of check.earlier) {
    if (isNearCopy(facts, candidate, keep))
      problems.push(tooClose(`"${label}"`, facts, candidate, keep, isPart));
  }
  return problems;
}

const MAX_HINTS = 4;

/**
 * Ways to differ more that Keep leaves free. For a whole screen, layout names the screen's own sections that haven't
 * changed yet; a part's variant may only rearrange the part. Look's hints are worded as `differingChoices` words its
 * choices, so one already made isn't offered again.
 */
const HINTS: Readonly<Record<DesignAspect, (unchanged: readonly string[] | null) => string[]>> = {
  layout: (unchanged) =>
    unchanged === null
      ? ["how the selected part arranges what's in it", "the spacing"]
      : ["the order of sections", ...unchanged.map((label) => `how "${label}" is laid out`), "the spacing"],
  look: () => ["the colors", "the type styles", "the fonts", "the corner radii"],
  text: () => ["the wording"],
  journey: () => ["where the buttons lead"],
};

function tooClose(
  other: string,
  facts: ScreenFacts,
  candidate: ScreenFacts,
  keep: Keep,
  isPart: boolean,
): string {
  const choices = differingChoices(facts, candidate, keep);
  const unchanged = isPart
    ? null
    : sectionsOf(facts.layout).flatMap(({ label }) =>
        label === undefined || choices.some((choice) => choice.includes(`"${label}"`)) ? [] : [label],
      );
  const hints = DESIGN_ASPECTS.filter((aspect) => !keep[aspect])
    .flatMap((aspect) => HINTS[aspect](unchanged))
    .filter((hint) => !choices.includes(hint))
    .slice(0, MAX_HINTS);
  const more = MIN_DIFFERING_CHOICES - choices.length;
  const what =
    choices.length === 0
      ? "it doesn't change anything that isn't fixed"
      : `only ${choices.join("; ")} changed`;
  const things = more === 1 ? "one more thing" : `at least ${more} things`;
  return `Too close to ${other}: ${what}. Change ${things}: ${orList(hints)}.`;
}

const orList = (items: readonly string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
