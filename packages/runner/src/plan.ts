import { type Keep, keepSchema } from "@variance/core";
import { MIN_DIFFERING_CHOICES } from "@variance/fingerprint";
import { z } from "zod";
import { ASPECT_NAMES } from "./aspect-names.js";

/** Every ask gets exactly this many variants, numbered from 1. */
export const VARIANT_NUMBERS = [1, 2, 3] as const;
const VARIANTS_PER_RUN = VARIANT_NUMBERS.length;
const MAX_LABEL_LENGTH = 60;
const MAX_CHOICE_LENGTH = 200;
const MAX_CHOICES = 12;

const WHITESPACE = /\s+/g;

export const choiceSchema = z.strictObject({
  aspect: keepSchema.keyof(),
  /** What the choice is about, such as "plan list" or "palette"; the same name across directions. */
  name: z.string().trim().min(1).max(MAX_LABEL_LENGTH),
  value: z.string().trim().min(1).max(MAX_CHOICE_LENGTH),
});

export const directionSchema = z.strictObject({
  label: z.string().trim().min(1).max(MAX_LABEL_LENGTH),
  choices: z.array(choiceSchema).min(1).max(MAX_CHOICES),
});

export const planSchema = z.strictObject({
  directions: z.array(directionSchema).length(VARIANTS_PER_RUN),
});

export type Choice = z.infer<typeof choiceSchema>;
export type Direction = z.infer<typeof directionSchema>;
export type Plan = z.infer<typeof planSchema>;

/**
 * Why a plan can't be drafted, or empty when it can: labels must differ from each other and from `earlierLabels`,
 * no choice may touch a kept aspect, and
 * every two directions must differ in at least `MIN_DIFFERING_CHOICES` choices. A choice one direction names and
 * another leaves out counts as differing, since leaving it out keeps the app's.
 */
export function planProblems(plan: Plan, keep: Keep, earlierLabels: readonly string[] = []): string[] {
  const problems: string[] = [];
  const labels = plan.directions.map((direction) => normalized(direction.label));
  if (new Set(labels).size < labels.length) problems.push("Each direction needs its own label.");
  const taken = new Set(earlierLabels.map(normalized));
  for (const direction of plan.directions) {
    if (taken.has(normalized(direction.label))) {
      problems.push(`"${direction.label}" is already an earlier variant's label; pick a new one.`);
    }
  }
  for (const direction of plan.directions) problems.push(...directionProblems(direction, keep));
  plan.directions.forEach((first, index) => {
    for (const second of plan.directions.slice(index + 1)) {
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

const normalized = (text: string) => text.toLowerCase().replace(WHITESPACE, " ").trim();
