import path from "node:path";
import { previewOf } from "./swift-preview.js";

/** The file Codual adds to each design, which makes its screen. */
export const ENTRY_FILE = "VariantsEntry.swift";
const SWIFT_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
// Built from the entry's own preview, in a copy of the entry file, so the preview's private helpers resolve.
const PREVIEW_HOST = "VariantsPreviewHost";
// Codual's own call to the view, when the view needs arguments and its file has no preview.
const MISSING_ARGUMENTS = /^VariantsEntry\.swift:\d+:\d+: missing arguments? for parameters? /;

/** The view type a job renders: its `component`, or for "default", the type named after the entry file. */
export function viewName(entry: string, component: string): string {
  const name = component === "default" ? path.posix.basename(entry, ".swift") : component;
  if (!SWIFT_IDENTIFIER.test(name))
    throw new Error(`${name} is not a Swift type name; pass the view as component.`);
  return name;
}

/**
 * The entry file and the view in it to show, made with no arguments: a host view built from the file's preview, added
 * at its end, when it has a preview Codual can use, else the screen's own.
 */
export function hostedEntry(source: string, view: string): { source: string; view: string } {
  const preview = previewOf(source, view);
  if (preview === undefined || "unusable" in preview) return { source, view };
  const state = preview.state.map((line) => `    ${line}\n`).join("");
  return {
    source: `${source}\n\nstruct ${PREVIEW_HOST}: View {\n${state}    var body: some View {${preview.body}}\n}\n`,
    view: PREVIEW_HOST,
  };
}

/** What the host in the app calls for the design's screen, as a view controller it then owns. */
export const screenMaker = (view: string) => `import SwiftUI

@_cdecl("variants_make_screen")
public func variantsMakeScreen() -> UnsafeMutableRawPointer {
    let screen = MainActor.assumeIsolated { UIHostingController(rootView: ${view}()) as UIViewController }
    return Unmanaged.passRetained(screen).toOpaque()
}
`;

/** A compile error, or for Codual's own call to a view that needs arguments, what to do about it. */
export function explainCompileError(line: string, view: string, entrySource: string): string {
  if (!MISSING_ARGUMENTS.test(line)) return line;
  const preview = previewOf(entrySource, view);
  return preview !== undefined && "unusable" in preview
    ? `Codual couldn't use ${view}'s #Preview; ${preview.unusable}.`
    : `Codual couldn't build ${view} without arguments; add a #Preview to its file so Codual knows how to show it.`;
}
