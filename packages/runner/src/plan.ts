import { DESIGN_ASPECTS, hierarchySchema, type Keep, MAX_EXPLORE } from "@codual/variants-core";
import { MIN_DIFFERING_CHOICES } from "@codual/variants-fingerprint";
import { z } from "zod";
import { ASPECT_NAMES } from "./aspect-names.js";

/** A run makes up to this many variants: one to refine or redo a variant, several to explore. */
export const MAX_VARIANTS = MAX_EXPLORE;
/** A run starts at most this many replacements, each for a variant rejected for good. */
export const MAX_REPLACEMENTS = 6;
/** The numbers a run's variants and replacements can have, from 1. */
export const VARIANT_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const MAX_LABEL_LENGTH = 60;
const MAX_CHOICE_LENGTH = 200;
const MAX_BET_LENGTH = 200;
/** Three to five lines under a design's cards, by how wide the panel is. */
const MAX_NOTE_LENGTH = 150;
const MAX_CONCEPT_LENGTH = 60;
const MAX_CHOICES = 12;

const WHITESPACE = /\s+/g;

/** What a finished variant changed and why, for the user: the why from then on, in place of its bet. */
export const noteSchema = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

export const choiceSchema = z.strictObject({
  aspect: z.enum(DESIGN_ASPECTS),
  /** What the choice is about, such as "plan list" or "palette"; the same name across directions. */
  name: z.string().trim().min(1).max(MAX_LABEL_LENGTH),
  value: z.string().trim().min(1).max(MAX_CHOICE_LENGTH),
});

export const directionSchema = z.strictObject({
  label: z.string().trim().min(1).max(MAX_LABEL_LENGTH),
  /** A short name for the direction's idea, such as "Remove the risk". */
  concept: z.string().trim().min(1).max(MAX_CONCEPT_LENGTH),
  /** The why: one plain sentence for the user on what this variant tries, until its note takes over. */
  bet: z.string().trim().min(1).max(MAX_BET_LENGTH),
  hierarchy: hierarchySchema,
  choices: z.array(choiceSchema).min(1).max(MAX_CHOICES),
});

export const planSchema = z.strictObject({
  directions: z.array(directionSchema).min(1).max(MAX_VARIANTS),
  /** The replacement this plan is for, once submitting has started; then it has one direction. */
  variant: z.literal(VARIANT_NUMBERS).exactOptional(),
});

export type Choice = z.infer<typeof choiceSchema>;
export type Direction = z.infer<typeof directionSchema>;
export type Plan = z.infer<typeof planSchema>;

export interface PlanRules {
  keep: Keep;
  /** How many directions the run asked for. */
  count: number;
  earlierLabels?: readonly string[];
  /** The concepts of the screen's variants from earlier runs, which a new direction can't repeat. */
  earlierConcepts?: readonly string[];
  /** The concept of the variant the run starts from, which every direction reuses with Concept kept. */
  baseConcept?: string | undefined;
  /** The bet of the variant the run starts from, which a direction's design note can't just repeat. */
  baseBet?: string | undefined;
  /** The run's directions already planned, which a replacement's must differ from like any two in a plan. */
  planned?: readonly Direction[];
  /** For a refine's replacement: the directions it replaces, from which it must differ in at least one choice. */
  replaced?: readonly Direction[];
}

/**
 * Why a plan can't be drafted, or empty when it can: it has `count` directions and no two share a label; with
 * Concept kept, every direction reuses the base's concept (or, without one, a single shared concept) and its bet
 * says what its design changes rather than repeating the base's; otherwise no
 * two share a concept or (with Layout free) a hierarchy, and none repeats an earlier variant's concept. No direction
 * repeats an earlier label, no choice touches a kept aspect, and every two directions differ in at least
 * `MIN_DIFFERING_CHOICES` choices. A choice one direction names and another leaves out counts as differing, since
 * leaving it out keeps the app's.
 */
export function planProblems(plan: Plan, rules: PlanRules): string[] {
  const { keep, count, earlierLabels = [] } = rules;
  const problems: string[] = [];
  if (plan.directions.length !== count) {
    problems.push(`Plan exactly ${count} direction${count === 1 ? "" : "s"}, one per variant.`);
  }
  const labels = plan.directions.map((direction) => normalized(direction.label));
  if (new Set(labels).size < labels.length) problems.push("Each direction needs its own label.");
  problems.push(...(keep.concept ? sameConcept(plan.directions, rules) : newConcepts(plan, rules)));
  const takenLabels = new Set(earlierLabels.map(normalized));
  for (const direction of plan.directions) {
    if (takenLabels.has(normalized(direction.label))) {
      problems.push(`"${direction.label}" is already an earlier variant's label; pick a new one.`);
    }
    problems.push(...directionProblems(direction, keep));
  }
  problems.push(...tooAlike([...(rules.planned ?? []), ...plan.directions]));
  for (const old of rules.replaced ?? []) {
    for (const direction of plan.directions.filter((each) => differingCount(old, each) === 0)) {
      problems.push(`"${direction.label}" makes the same choices as "${old.label}"; change at least one.`);
    }
  }
  return problems;
}

/**
 * With Concept kept: a problem for each direction whose concept isn't the base's (or the first direction's), and for
 * each whose bet repeats the base's instead of saying what its design changes.
 */
function sameConcept(directions: readonly Direction[], { baseConcept, baseBet }: PlanRules): string[] {
  const concept = baseConcept ?? directions[0]?.concept;
  const problems: string[] = [];
  for (const direction of directions) {
    if (concept !== undefined && normalized(direction.concept) !== normalized(concept)) {
      problems.push(
        `"${direction.label}" has the concept "${direction.concept}", but Concept is fixed; use "${concept}".`,
      );
    }
    if (baseBet !== undefined && normalized(direction.bet) === normalized(baseBet)) {
      problems.push(
        `"${direction.label}" repeats the bet it starts from; say what its design changes, such as "Plans as a two-up comparison, same promise".`,
      );
    }
  }
  return problems;
}

/** With Concept free: each direction's own concept and, with Layout free, its own hierarchy, none taken earlier. */
function newConcepts(plan: Plan, { keep, earlierConcepts = [], planned = [] }: PlanRules): string[] {
  const problems = repeated(plan.directions, "concept", (direction) => direction.concept);
  // With Layout kept, every direction keeps the current hierarchy.
  if (!keep.layout) problems.push(...repeated([...planned, ...plan.directions], "hierarchy", hierarchyKey));
  const taken = new Set(earlierConcepts.map(normalized));
  for (const direction of plan.directions) {
    if (taken.has(normalized(direction.concept))) {
      problems.push(
        `"${direction.label}" repeats the concept "${direction.concept}" of an earlier variant; bet on a new one.`,
      );
    }
  }
  return problems;
}

/** A problem for each direction whose `key` an earlier direction in the plan already has. */
function repeated(
  directions: readonly Direction[],
  what: string,
  key: (direction: Direction) => string,
): string[] {
  const seen = new Map<string, string>();
  const problems: string[] = [];
  for (const direction of directions) {
    const value = normalized(key(direction));
    const earlier = seen.get(value);
    if (earlier === undefined) seen.set(value, direction.label);
    else problems.push(`"${earlier}" and "${direction.label}" have the same ${what}; make each its own.`);
  }
  return problems;
}

const hierarchyKey = ({ hierarchy }: Direction) =>
  JSON.stringify([hierarchy.first, hierarchy.action, hierarchy.order].map(normalized));

function tooAlike(directions: readonly Direction[]): string[] {
  const problems: string[] = [];
  directions.forEach((first, index) => {
    for (const second of directions.slice(index + 1)) {
      const differing = differingCount(first, second);
      if (differing < MIN_DIFFERING_CHOICES) {
        problems.push(
          `"${first.label}" and "${second.label}" differ in ${differing} choice${differing === 1 ? "" : "s"}; make them differ in at least ${MIN_DIFFERING_CHOICES}.`,
        );
      }
    }
  });
  return problems;
}

function directionProblems(direction: Direction, keep: Keep): string[] {
  const problems: string[] = [];
  const names = new Set<string>();
  for (const choice of direction.choices) {
    if (keep[choice.aspect]) {
      problems.push(`"${direction.label}" changes ${ASPECT_NAMES[choice.aspect]}, which Keep holds.`);
    }
    const key = choiceKey(choice);
    if (names.has(key)) problems.push(`"${direction.label}" names the choice "${choice.name}" twice.`);
    names.add(key);
  }
  return problems;
}

function differingCount(first: Direction, second: Direction): number {
  const values = (direction: Direction) =>
    new Map(direction.choices.map((choice) => [choiceKey(choice), normalized(choice.value)]));
  const [firstValues, secondValues] = [values(first), values(second)];
  const keys = new Set([...firstValues.keys(), ...secondValues.keys()]);
  return [...keys].filter((key) => firstValues.get(key) !== secondValues.get(key)).length;
}

const choiceKey = (choice: Choice) => `${choice.aspect}:${normalized(choice.name)}`;

/** Text as plans compare it: case and spacing aside. */
export const normalized = (text: string) => text.toLowerCase().replace(WHITESPACE, " ").trim();
