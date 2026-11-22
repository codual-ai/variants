import type { Selection } from "@variance/core";
import type { CodeSpan, ScreenFacts } from "@variance/fingerprint";
import type { ScreenFile } from "designlane/read";
import type { FileChanges } from "./worktree-changes.js";

/**
 * Reads the facts the checks compare, shaped like Designlane's `designlane/read`: `readApp(root)` once, then
 * `withChanges` for each variant's files without reading the project again.
 */
export interface FactsProvider {
  readApp(root: string): Promise<AppFacts>;
}

/** A screen of the app, as the screen picker lists it. */
export interface ScreenSummary {
  /** Designlane's screen id, as used in a `Selection`. */
  id: string;
  name: string;
  /** The file declaring it, relative to the root. */
  file: string;
  framework: "swiftui" | "compose" | "react-native";
}

/** One of a screen's main parts, as the Selector offers it. */
export interface ScreenPartFacts {
  id: string;
  label: string;
  span: CodeSpan;
}

export interface AppFacts {
  /** The app's screens, best first; components a screen places aren't listed. */
  screens(): readonly ScreenSummary[];
  /** The app with these files replaced (null deletes one), read copy-on-write. */
  withChanges(changes: FileChanges): Promise<AppFacts>;
  /** The selected screen's or part's facts: token uses, layout, strings and journey. */
  screenFacts(selection: Selection): ScreenFacts;
  /** The files that explain the selection, relative to the root, each with why it's related. */
  filesFor(selection: Selection): readonly ScreenFile[];
  /** The screen's main parts; empty when it has none to pick. */
  parts(screen: string): readonly ScreenPartFacts[];
}

// The screen's own code and the views it places; the files it imports, its state types and its theme serve other
// screens too, so a variant can't change them.
const SCREEN_CODE: ReadonlySet<ScreenFile["why"]> = new Set(["declaration", "child-view"]);

/** The files a variant of the selection may change. */
export function screenCode(app: AppFacts, selection: Selection): string[] {
  return app
    .filesFor(selection)
    .filter((file) => SCREEN_CODE.has(file.why))
    .map((file) => file.file);
}

/** For a part selection, where the part is in the base; throws when the screen has no such part. */
export function partSpan(app: AppFacts, selection: Selection): CodeSpan | undefined {
  if (selection.kind !== "part") return undefined;
  const part = app.parts(selection.screen).find((each) => each.id === selection.part);
  if (part === undefined) throw new Error(`The screen has no part ${JSON.stringify(selection.part)}.`);
  return part.span;
}
