import { useState } from "react";
import type { ShownAsk } from "../shown-asks.js";
import type { ActionOutcome } from "../types.js";
import { answered } from "../workspace/use-naming.js";
import { type Check, checkOf, choosable, pressed, restoredWith } from "./archive-choice.js";
import type { Outline } from "./outline.js";

export type SaveArchived = (rounds: readonly string[], isArchived: boolean) => Promise<ActionOutcome>;

/** What the rounds' list is for now: looking, or choosing what to archive. */
type Mode = "list" | "choosing";

export interface ArchiveInput {
  readonly outline: Outline;
  /** The archived rounds, in the order asked. */
  readonly archived: readonly ShownAsk[];
  /** The rounds that can't be archived now, and why. */
  readonly notArchivable: Readonly<Record<string, string>>;
  /** `null` when the source can't archive. */
  readonly save: SaveArchived | null;
}

const checkOfAll = (chosen: number, all: number): Check => {
  if (chosen === 0) return "false";
  return chosen === all ? "true" : "mixed";
};

/** Archive on one screen: what's being chosen, and restoring; `null` when the source can't archive. */
export function useArchive({ outline, archived, notArchivable, save }: ArchiveInput) {
  const [mode, setMode] = useState<Mode>("list");
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [isSaving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (save === null) return null;
  const all = choosable(outline, notArchivable);
  // A round that can't be archived any more, as one just asked from, is no longer chosen.
  const chosen = new Set(all.filter((round) => checked.has(round)));
  const enter = (next: Mode) => {
    setMode(next);
    setChecked(new Set());
    setFailure(null);
  };
  const send = async (rounds: readonly string[], isArchived: boolean) => {
    setSaving(true);
    setFailure(null);
    const outcome = await answered(save(rounds, isArchived));
    setSaving(false);
    if (!outcome.ok) setFailure(`${isArchived ? "Not archived." : "Not restored."} ${outcome.reason}`);
    else if (isArchived) enter("list");
  };
  return {
    mode,
    chosen,
    isSaving,
    /** Why the last change wasn't saved; `null` when it was. */
    failure,
    allCheck: checkOfAll(chosen.size, all.length),
    checkOf: (round: string) => checkOf(outline, chosen, round),
    /** Why a round can't be archived, or `undefined`. */
    whyNot: (round: string): string | undefined => notArchivable[round],
    /** Lets go of why the last change wasn't saved, as the person goes on. */
    clearFailure: () => setFailure(null),
    press: (round: string) => setChecked(pressed(outline, chosen, round)),
    pressAll: () => setChecked(new Set(chosen.size === all.length ? [] : all)),
    choose: () => enter("choosing"),
    close: () => enter("list"),
    archive: () => void send([...chosen], true),
    /** Restores a round with what was archived under it. */
    restore: (round: string) => void send(restoredWith(archived, round), false),
  };
}

export type Archive = NonNullable<ReturnType<typeof useArchive>>;
