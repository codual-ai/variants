import path from "node:path";
import type { Selection } from "@codual/variants-core";
import type { CodeSpan, FileTokens, ScreenFacts } from "@codual/variants-fingerprint";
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

/** The app's named colors and type styles, each keyed by how the code refers to it. */
export interface AppTokens {
  /** `colors.accent`: `#3366cc`, or `#3366cc, dark #99bbff`. */
  colors: Readonly<Record<string, string>>;
  /** `type.title`: `30 heavy`, with the family first when it isn't the system font. */
  type: Readonly<Record<string, string>>;
  /** `spacing.md`: 16, the spacing scale the code names; absent when it names none. */
  spacing?: Readonly<Record<string, number>>;
  /** `radius.md`: 12, the corner scale the code names; absent when it names none. */
  radii?: Readonly<Record<string, number>>;
  /** The app's own components a variant can place, by name; absent when it has none. */
  components?: readonly string[];
}

/** Every value the app already uses, anywhere, which a variant's new values are checked against. */
export interface Palette {
  /** `#rrggbb`, light and dark, in every theme. */
  colors: readonly string[];
  typeSizes: readonly number[];
  /** Empty when the app names no spacing scale, so spacing isn't checked; corners likewise. */
  spacing: readonly number[];
  radii: readonly number[];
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
  /** The app's tokens in the selection's framework, for the agent to design with. */
  tokens(selection: Selection): AppTokens;
  /** The values the selection's framework uses; without it, a variant's values aren't checked. */
  palette?(selection: Selection): Palette;
  /** The values one file uses; undefined for a file that isn't code of the app's frameworks. */
  fileTokens?(file: string): FileTokens | undefined;
  /** The screen's main parts; empty when it has none to pick. */
  parts(screen: string): readonly ScreenPartFacts[];
  /** Where Designlane stopped reading the screen's layout, when it couldn't read it. */
  unreadableLayout(screen: string): CodeSpan | undefined;
  /** What the scan left out: whether it stopped at its limit of files, and the folders it couldn't open. */
  readonly skipped: { readonly truncated: boolean; readonly unreadable: readonly string[] };
}

/** Says, without blaming the code, that Codual can't read the screen's layout at `span` yet. */
export const unreadableLayoutMessage = (span: CodeSpan): string =>
  `Codual can't read this screen's layout yet (${path.basename(span.file)} line ${span.line})`;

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

/** For a part selection, where the part is in the base; undefined for a whole screen, or a part it no longer has. */
export function partSpan(app: AppFacts, selection: Selection): CodeSpan | undefined {
  if (selection.kind !== "part") return undefined;
  return app.parts(selection.screen).find((each) => each.id === selection.part)?.span;
}
