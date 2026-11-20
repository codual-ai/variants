import type { Selection } from "@variance/core";
import type { CodeSpan, ScreenFacts } from "@variance/fingerprint";
import type { FileChanges } from "./worktree-changes.js";

/**
 * Reads the facts the checks compare, shaped like Designlane's `designlane/read`: `readApp(root)` once, then
 * `withChanges` for each variant's files without reading the project again.
 */
export interface FactsProvider {
  readApp(root: string): Promise<AppFacts>;
}

export interface AppFacts {
  /** The app with these files replaced (null deletes one), read copy-on-write. */
  withChanges(changes: FileChanges): AppFacts;
  /** The selected screen's or flow's facts: token uses, layout, strings and journey. */
  screenFacts(selection: Selection): ScreenFacts;
  /** The source files the selection is drawn from, relative to the root. */
  filesFor(selection: Selection): readonly string[];
  /** Where the part is in its screen's code, or undefined when the screen has no such part. */
  partSpan(screen: string, part: string): CodeSpan | undefined;
}

/**
 * Waiting on Designlane: its read API (`designlane/read`, with `tokensIn`, `filesFor` and the layout and strings
 * readers) isn't published yet. Until it is, runs need a `FactsProvider` passed in.
 */
export const designlaneFacts: FactsProvider = {
  readApp: () =>
    Promise.reject(
      new Error(
        "Designlane's read API isn't published yet, so Variance can't read the app's screens on its own.",
      ),
    ),
};

/** For a part selection, where the part is in the base; throws when the screen has no such part. */
export function partSpan(app: AppFacts, selection: Selection): CodeSpan | undefined {
  if (selection.kind !== "part") return undefined;
  const span = app.partSpan(selection.screen, selection.part);
  if (span === undefined) throw new Error(`The screen has no part ${JSON.stringify(selection.part)}.`);
  return span;
}
