import { MAX_REFERENCES } from "@codual/variants-core/browser";
import { useState } from "react";
import { type AddedReference, imageReferences, SAVED_AS_LINK } from "../asks/references.js";
import type { ShownFind } from "../types.js";
import type { FindState } from "./find-card.js";

interface Likes {
  readonly references: readonly AddedReference[];
  /** Images the ask box is still reading, which take up places too. */
  readonly reading: number;
  readonly onReferencesChange: (
    change: (current: readonly AddedReference[]) => readonly AddedReference[],
  ) => void;
  /** A liked picture being added counts as reading, so the ask waits for it. */
  readonly onReadingChange: (change: (count: number) => number) => void;
}

const isFrom = (reference: AddedReference, find: ShownFind) =>
  reference.kind === "link" ? reference.url === find.url : reference.source === find.url;

/** The find's picture as an image reference credited to its page, or a link when there's no picture to add. */
async function referenceOf(find: ShownFind): Promise<AddedReference> {
  const link = { kind: "link", url: find.url } as const;
  if (find.image === undefined) return link;
  try {
    const response = await fetch(find.image);
    const [image] = response.ok ? await imageReferences([await response.blob()]) : [];
    if (image?.kind === "image") return { ...image, source: find.url };
  } catch {
    // Falls through to the link.
  }
  return { ...link, note: SAVED_AS_LINK };
}

/** What ♥ does for each find, and which finds are in the ask. */
export function useLikes({ references, reading, onReferencesChange, onReadingChange }: Likes) {
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const like = (find: ShownFind) => {
    setSaving((current) => new Set(current).add(find.url));
    onReadingChange((count) => count + 1);
    void referenceOf(find)
      .then((reference) => onReferencesChange((current) => [...current, reference].slice(0, MAX_REFERENCES)))
      .finally(() => {
        setSaving((current) => new Set([...current].filter((url) => url !== find.url)));
        onReadingChange((count) => count - 1);
      });
  };
  const isIn = (find: ShownFind) => references.some((reference) => isFrom(reference, find));
  /** In the ask, or on its way there. */
  const isLiked = (find: ShownFind) => isIn(find) || saving.has(find.url);
  const stateOf = (find: ShownFind): FindState => {
    const isSaving = saving.has(find.url);
    const isAdded = isIn(find);
    return {
      isAdded: isAdded || isSaving,
      isSaving,
      isFull: references.length + reading >= MAX_REFERENCES,
      onToggle: () =>
        isAdded
          ? onReferencesChange((current) => current.filter((reference) => !isFrom(reference, find)))
          : like(find),
    };
  };
  return { stateOf, isLiked };
}
