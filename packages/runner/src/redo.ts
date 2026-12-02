import type { Hierarchy } from "@codual/variants-core";
import { type Direction, normalized } from "./plan.js";

/** How many choices a redo's plan makes: enough to see, few enough to stay the same design. */
const REDO_CHOICES = { min: 2, max: 4 } as const;

/** What a redo's agent is told before its guide. What its plan and its locks don't check is only asked. */
export const REDO_INSTRUCTION = [
  "This ask is a redo: one more take on the design in startsFrom, which stays as it is. The folder you write in",
  "already holds that design's code. The ask is what that design was made for, so it's already answered: don't apply",
  "it again. Keep the design's concept, and the first element of its hierarchy, exactly as startsFrom says them.",
  `Make ${REDO_CHOICES.min} to ${REDO_CHOICES.max} things differently, in what isn't Fixed, such as how a section is`,
  "arranged, its proportions or its emphasis, and plan only those as its choices. Keep everything the design has: all its content, parts and buttons, and",
  "where they lead; add and remove nothing. Side by side, someone should see at once that it's the same design, and",
  "that it's drawn differently.",
].join(" ");

/**
 * Why a redo's direction can't be drafted, beyond any plan's rules: it must put the same element first as the design
 * it redoes, when that was saved, and make few choices. It says nothing about the code written from it.
 */
export function redoProblems({ label, hierarchy, choices }: Direction, redone: Hierarchy | undefined) {
  const problems: string[] = [];
  if (redone !== undefined && normalized(hierarchy.first) !== normalized(redone.first)) {
    problems.push(`"${label}" puts "${hierarchy.first}" first; a redo keeps "${redone.first}" first.`);
  }
  if (choices.length < REDO_CHOICES.min || choices.length > REDO_CHOICES.max) {
    problems.push(
      `"${label}" makes ${choices.length} choice${choices.length === 1 ? "" : "s"}; a redo makes ${REDO_CHOICES.min} to ${REDO_CHOICES.max}.`,
    );
  }
  return problems;
}
