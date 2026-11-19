import type { Aspect, Keep } from "@variance/core";
import { type ComparedUse, type ComparedUses, comparedUsesOf } from "./compared-uses.js";
import type { ScreenFacts } from "./facts.js";
import { hashDistance } from "./image-hash.js";
import { journeyReasons } from "./journey.js";
import { sectionChoices } from "./sections.js";
import { checkDepth } from "./shapes.js";
import { textReasons } from "./text.js";
import { ASPECT_OF, GROUP_NAMES, groupsOf } from "./token-reasons.js";

/** Two variants must differ in at least this many choices among the aspects being varied. */
export const MIN_DIFFERING_CHOICES = 2;

/**
 * Renders whose difference hashes are at most this many bits apart (of 64) look the same. A difference hash reads
 * where brightness rises or falls, so a new palette with the same light and dark areas stays within it, while one
 * that turns light areas dark, or a moved section, doesn't.
 */
export const SAME_RENDER_DISTANCE = 4;

/**
 * The choices two screens make differently, among the aspects not kept. A choice is:
 * - layout: the screen's outer containers, each section inside them (see `sectionChoices`), and the spacing;
 * - look: the palette, the type styles, the fonts and the corner radii;
 *
 * where spacing and each look group is one choice, its set of resolved values, so a token and a raw value that
 * look alike are the same choice.
 * - text: each string changed, added or removed;
 * - journey: each screen and each action target changed, added or removed.
 */
export function differingChoices(first: ScreenFacts, second: ScreenFacts, keep: Keep): string[] {
  checkDepth(first.layout, second.layout);
  const varied = (aspect: Aspect) => !keep[aspect];
  const uses: [ComparedUses, ComparedUses] = [comparedUsesOf(first.tokens), comparedUsesOf(second.tokens)];
  return [
    ...(varied("layout")
      ? [...sectionChoices(first.layout, second.layout), ...tokenChoices(uses, "layout")]
      : []),
    ...(varied("look") ? tokenChoices(uses, "look") : []),
    ...(varied("text") ? textReasons(first.strings, second.strings) : []),
    ...(varied("journey") ? journeyReasons(first.journey, second.journey) : []),
  ];
}

/**
 * Whether two variants are too alike to offer side by side: fewer than `MIN_DIFFERING_CHOICES` differing choices
 * among the aspects not kept and, when both have renders, renders that look the same. Either kind of difference is
 * enough to keep both.
 */
export function isNearCopy(first: ScreenFacts, second: ScreenFacts, keep: Keep): boolean {
  if (differingChoices(first, second, keep).length >= MIN_DIFFERING_CHOICES) return false;
  if (first.renderHash === undefined || second.renderHash === undefined) return true;
  return hashDistance(first.renderHash, second.renderHash) <= SAME_RENDER_DISTANCE;
}

function tokenChoices(
  [firstTokens, secondTokens]: [ComparedUses, ComparedUses],
  aspect: "layout" | "look",
): string[] {
  return groupsOf(aspect)
    .filter((group) => !sameValues(firstTokens[group], secondTokens[group]))
    .map((group) => `${ASPECT_OF[group]}: ${GROUP_NAMES[group]}`);
}

function sameValues(first: readonly ComparedUse[], second: readonly ComparedUse[]): boolean {
  const [left, right] = [new Set(first.map(resolvedValue)), new Set(second.map(resolvedValue))];
  return left.size === right.size && [...left].every((value) => right.has(value));
}

// An unresolved token is told apart by its key and theme, the only things known about its value.
const resolvedValue = (use: ComparedUse) =>
  JSON.stringify(
    use.value === undefined
      ? ["unresolved", use.token?.key ?? null, use.token?.theme ?? null]
      : ["value", use.value.key],
  );
