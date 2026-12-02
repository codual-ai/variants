import { useState } from "react";
import type { VariantsSnapshot, VariantsSource } from "../types.js";
import { answered } from "./use-naming.js";

export interface Stars {
  /** The open screen's starred variants, with the stars still being saved. */
  readonly starred: ReadonlySet<string>;
  /** Stars a variant, or takes its star away; `name` is what it's called where it was clicked. */
  readonly toggle: (variantId: string, name: string) => void;
  /** Why the last star on this screen couldn't be saved; `null` when it was. */
  readonly failure: string | null;
}

/**
 * The open screen's stars, each showing as clicked while it's saved, and back as it was if it can't be. Variant ids are
 * unique across screens, so one still saving is shown only where it is.
 */
export function useStars(source: VariantsSource, snapshot: VariantsSnapshot): Stars | null {
  const { screen } = snapshot;
  const [saving, setSaving] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [failure, setFailure] = useState<{ readonly screen: string; readonly words: string } | null>(null);
  const star = source.star?.bind(source);
  if (star === undefined) return null;
  const starred = new Set(snapshot.starred);
  for (const [id, isStarred] of saving) {
    if (isStarred) starred.add(id);
    else starred.delete(id);
  }
  const toggle = (id: string, name: string) => {
    if (saving.has(id)) return;
    const isStarred = !starred.has(id);
    setFailure(null);
    setSaving((all) => new Map(all).set(id, isStarred));
    void answered(star(screen, id, isStarred)).then((outcome) => {
      setSaving((all) => new Map([...all].filter(([each]) => each !== id)));
      if (outcome.ok) return;
      const words = `${name} ${isStarred ? "wasn’t starred" : "is still starred"}. ${outcome.reason}`;
      setFailure({ screen, words });
    });
  };
  return { starred, toggle, failure: failure?.screen === screen ? failure.words : null };
}
