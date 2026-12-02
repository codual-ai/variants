import { type Keep, leavesRoom } from "@codual/variants-core";
import type { SavedReferences } from "./saved-references.js";
import type { ScreenState } from "./store.js";

export const NOTHING_TO_REDO = "Redo makes another take on a variant, so put one on the phone first.";
const NO_ASK_KEPT = "Codual doesn't have the ask that made this variant, so it can't redo it.";
const PICTURES_GONE =
  "Codual can't find the pictures this variant was asked with any more, so it can't redo it. Refine it instead.";

/** What a redo of the variant `from` asks: what the ask that made it asked, about the whole screen, held near it. */
export async function redoOf(screen: string, from: string, { asks }: ScreenState, kept: SavedReferences) {
  const made = asks.find((ask) => ask.variants.includes(from));
  if (made === undefined) throw new Error(NO_ASK_KEPT);
  const references = await kept.load(made.references ?? []);
  if (references === undefined) throw new Error(PICTURES_GONE);
  return {
    text: made.text,
    mode: "refine",
    quickAsk: "redo",
    from,
    // A part's id belongs to the screen that ask started from, so on this variant it could name another part.
    selection: { kind: "screen", screen },
    keep: redoKeep(made.keep),
    keepOnce: true,
    references,
  } as const;
}

/**
 * The locks of the ask that made the variant, and its design direction, its journey and its words: checked, so a redo
 * keeps every string and every place its buttons lead to. The words stay free only where nothing else is.
 */
function redoKeep(keep: Keep): Keep {
  const held = { ...keep, concept: true, journey: true, text: true };
  return leavesRoom(held) ? held : { ...held, text: false };
}
