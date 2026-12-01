import type { Keep, Selection, Tree } from "@codual/variants-core/browser";
import type { DraftContents } from "../asks/ask-draft.js";
import type { AddedReference } from "../asks/references.js";
import { ASPECT_ORDER } from "../fixed.js";
import type { Ask, AskMode } from "../types.js";
import type { ShownView } from "./shown-view.js";

/** The ask box and workspace as they were before Edit, which Cancel puts back. */
export interface BeforeEdit {
  readonly draft: DraftContents;
  readonly references: readonly AddedReference[];
  readonly mode: AskMode;
  readonly count: number;
  readonly part: Selection | null;
  readonly base: string;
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

/** What the next ask grows from, keeps and is about, and whether it can refine. */
export interface AskTarget {
  readonly from: string;
  readonly fixed: Keep;
  readonly selection: Selection;
  /** Whether it grows from a variant rather than your current screen, so it can refine. */
  readonly hasBase: boolean;
}

export const sameKeep = (one: Keep, other: Keep) =>
  ASPECT_ORDER.every((aspect) => one[aspect] === other[aspect]);

/**
 * The next ask's target. While editing, it grows from the round's starting point with the round's Fixed until the
 * workspace shows it; its section once that starting point is the base, the round's until then.
 */
export function askTarget(editing: Editing | null, view: ShownView, fixed: Keep, tree: Tree): AskTarget {
  const from = editing?.ask.from ?? view.base.id;
  const selection =
    editing === null || view.base.id === editing.ask.from ? view.selection : editing.ask.selection;
  return {
    from,
    fixed: editing?.fixed ?? fixed,
    selection,
    hasBase: tree.variants.some((variant) => variant.id === from && variant.parent !== null),
  };
}
