import { type Keep, leavesRoom, type Reference } from "@codual/variants-core";
import type { SavedReference } from "../api.js";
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
  return {
    text: made.text,
    mode: "refine",
    quickAsk: "redo",
    from,
    // A part's id belongs to the screen that ask started from, so on this variant it could name another part.
    selection: { kind: "screen", screen },
    keep: redoKeep(made.keep),
    keepOnce: true,
    references: await referencesFrom(made.references ?? [], kept),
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

/** The references as they were sent, or a refusal when a picture is gone, so none is ever left out unsaid. */
function referencesFrom(saved: readonly SavedReference[], kept: SavedReferences): Promise<Reference[]> {
  return Promise.all(saved.map((reference) => referenceFrom(reference, kept)));
}

async function referenceFrom(saved: SavedReference, kept: SavedReferences): Promise<Reference> {
  if (saved.kind === "link") return saved;
  const picture = await kept.read(saved.file);
  if (picture === undefined) throw new Error(PICTURES_GONE);
  const source = saved.source === undefined ? {} : { source: saved.source };
  return { kind: "image", data: picture.data.toString("base64"), ...source };
}
