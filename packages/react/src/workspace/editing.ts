import type { Keep } from "@codual/variants-core/browser";
import type { DraftContents } from "../asks/ask-draft.js";
import type { AddedReference } from "../asks/references.js";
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
}

/** A round loaded into the ask box to edit and send again as a new round beside it, or an ask taken out of the queue. */
export interface Editing {
  readonly ask: Ask;
  /** "Round 1.1". */
  readonly round: string;
  readonly before: BeforeEdit;
  /** What its ask locks, for that ask alone: the round's, as changed since; what every ask locks stays as it is. */
  readonly fixed: Keep;
  /** How many of the round's images couldn't be loaded into the box. */
  readonly missing: number;
  /** Stops loading its images into the box once the edit ends or another starts. */
  readonly loading: AbortController;
  /**
   * For an ask taken out of the queue, whether its "Editing" label still shows: Cancel only drops it, leaving the ask
   * in the box, as it's no longer queued. `null` for a round, which Cancel puts back as the box was.
   */
  readonly queueLabel: "shown" | "dropped" | null;
}
