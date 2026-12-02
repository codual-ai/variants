import type { Keep } from "@codual/variants-core/browser";
import type { DraftContents } from "../asks/ask-draft.js";
import type { AddedReference } from "../asks/references.js";
import { ASPECT_ORDER } from "../fixed.js";
import type { Ask, AskMode } from "../types.js";
import type { SelectedPart } from "./use-selection.js";

/** The ask box and workspace as they were before Edit, which Cancel puts back. */
export interface BeforeEdit {
  readonly draft: DraftContents;
  readonly references: readonly AddedReference[];
  readonly mode: AskMode;
  readonly count: number;
  readonly part: SelectedPart | null;
  readonly shown: string;
  readonly fixed: Keep;
}

/** A round loaded into the ask box to edit and send again as a new round beside it. */
export interface Editing {
  readonly ask: Ask;
  /** "Round 1.1". */
  readonly round: string;
  readonly before: BeforeEdit;
  /** The round's Fixed, sent until the workspace shows it, so an ask sent at once can't use the Fixed before. */
  readonly fixed: Keep | null;
  /** How many of the round's images couldn't be loaded into the box. */
  readonly missing: number;
  /** Stops loading its images into the box once the edit ends or another starts. */
  readonly loading: AbortController;
}

export const sameKeep = (one: Keep, other: Keep) =>
  ASPECT_ORDER.every((aspect) => one[aspect] === other[aspect]);
