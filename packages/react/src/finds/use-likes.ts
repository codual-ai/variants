import { useState } from "react";
import {
  type AddedReference,
  type AskReferences,
  imageReferences,
  SAVED_AS_LINK,
} from "../asks/references.js";
import type { ShownFind } from "../types.js";
import type { FindState, FindStatus } from "./find-card.js";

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
export function useLikes({ references, isFull, addWhileReading, removeWhere }: AskReferences) {
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const add = (find: ShownFind) => {
    setSaving((current) => new Set(current).add(find.url));
    const read = referenceOf(find).then((reference) => [reference]);
    void addWhileReading(1, read).finally(() =>
      setSaving((current) => new Set([...current].filter((url) => url !== find.url))),
    );
  };
  const statusOf = (find: ShownFind): FindStatus => {
    if (saving.has(find.url)) return "saving";
    if (references.some((reference) => isFrom(reference, find))) return "added";
    return "absent";
  };
  /** In the ask, or on its way there. */
  const isLiked = (find: ShownFind) => statusOf(find) !== "absent";
  const stateOf = (find: ShownFind): FindState => ({
    status: statusOf(find),
    isFull,
    onToggle: () =>
      statusOf(find) === "added" ? removeWhere((reference) => isFrom(reference, find)) : add(find),
  });
  return { stateOf, isLiked };
}
