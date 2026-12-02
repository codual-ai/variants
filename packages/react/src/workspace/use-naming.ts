import { useState } from "react";
import type { ActionOutcome, VariantsSnapshot, VariantsSource } from "../types.js";
import { NO_ANSWER } from "./pending-action.js";

/** How long a name or star may take to save before it counts as failed. */
const SAVE_TIMEOUT_MS = 10_000;

/** Where a name can be changed: above the phone, or the ask box's top line. */
export type NamePlace = "phone" | "ask";

/** A variant's name being changed, until it's saved or left as it was. */
export interface NameEdit {
  readonly variant: string;
  /** The variant's screen, which may not be the open one by the time it's saved again. */
  readonly screen: string;
  /** The name it had. */
  readonly name: string;
  readonly text: string;
  /** Where its box is while typing; anywhere else shows the name. */
  readonly place: NamePlace;
  readonly state:
    | { readonly kind: "typing" }
    | { readonly kind: "saving" }
    | { readonly kind: "failed"; readonly reason: string };
}

export interface Naming {
  readonly edits: readonly NameEdit[];
  /** Opens the box, or keeps what's typed in it. */
  readonly type: (edit: Omit<NameEdit, "state">) => void;
  /** Saves what was typed, or closes the box when that's the name it had. */
  readonly save: (edit: NameEdit) => void;
  readonly cancel: (edit: NameEdit) => void;
}

/** The names being changed, kept here so one that couldn't be saved outlives a look at another variant. */
export function useNaming(source: VariantsSource): Naming | null {
  const [edits, setEdits] = useState<readonly NameEdit[]>([]);
  const rename = source.rename?.bind(source);
  if (rename === undefined) return null;
  const cancel = (edit: NameEdit) => setEdits((all) => all.filter(({ variant }) => variant !== edit.variant));
  const put = (edit: NameEdit) =>
    setEdits((all) => [...all.filter(({ variant }) => variant !== edit.variant), edit]);
  const save = (edit: NameEdit) => {
    const text = edit.text.replace(/\s+/g, " ").trim();
    if (text === edit.name) return cancel(edit);
    put({ ...edit, state: { kind: "saving" } });
    void answered(rename(edit.screen, edit.variant, text)).then((outcome) => {
      if (outcome.ok) cancel(edit);
      else put({ ...edit, state: { kind: "failed", reason: outcome.reason } });
    });
  };
  return { edits, type: (edit) => put({ ...edit, state: { kind: "typing" } }), save, cancel };
}

/** A variant, to rename; `null` when it has no name yet, or names can't be changed. */
export function renamingOf(naming: Naming | null, { screen, details }: VariantsSnapshot, variant: string) {
  if (naming === null || details[variant] === undefined) return null;
  return { variant, screen, naming };
}

/** How a save went; one that fails or never answers counts as not saved. */
export function answered(saving: Promise<ActionOutcome>): Promise<ActionOutcome> {
  const noAnswer: ActionOutcome = { ok: false, reason: NO_ANSWER };
  const timeout = new Promise<ActionOutcome>((resolve) => setTimeout(resolve, SAVE_TIMEOUT_MS, noAnswer));
  return Promise.race([saving.catch(() => noAnswer), timeout]);
}
