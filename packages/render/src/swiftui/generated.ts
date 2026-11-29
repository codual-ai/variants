import path from "node:path";
import { previewOf } from "./swift-preview.js";

// The host app links the `VariantsScreens` product of the local package in `Variants/`. Each variant compiles
// as its own module, so variants can declare the same types and one build covers them all.
export const PACKAGE_FOLDER = "Variants";
export const SCREENS_MODULE = "VariantsScreens";
const ENTRY_FILE = "VariantsEntry.swift";
const STUBS_FILE = "VariantsStubs.swift";
/** The files the harness writes into each variant module, lowercased, which a job can't carry. */
export const GENERATED_FILES: ReadonlySet<string> = new Set(
  [ENTRY_FILE, STUBS_FILE].map((name) => name.toLowerCase()),
);
const SWIFT_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
// Built from the entry's own preview, in a copy of the entry file, so the preview's private helpers resolve.
const PREVIEW_HOST = "VariantsPreviewHost";

export const variantModule = (index: number) => `VariantsVariant${index}`;
export const variantFolder = (index: number) => path.posix.join("Sources", variantModule(index));

/** What one variant module compiles: the screen's Swift files with the variant's on top, plus stubs. */
export interface ModulePlan {
  id: string;
  /** The screen's file, among `files`. */
  entry: string;
  files: ReadonlyMap<string, string>;
  /** Types the screen uses that the job didn't carry. */
  stubTypes: ReadonlySet<string>;
}

/** The whole local package: every variant module, the stubbed modules and the registry the host reads. */
export function packageFiles(
  modules: readonly ModulePlan[],
  stubModules: ReadonlySet<string>,
  view: string,
): Map<string, string> {
  const files = new Map<string, string>([
    ["Package.swift", manifest(modules.length, [...stubModules].sort())],
    [path.posix.join("Sources", SCREENS_MODULE, "Screens.swift"), screensFile(modules)],
  ]);
  for (const name of stubModules) {
    files.set(
      path.posix.join("Stubs", name, `${name}.swift`),
      `// Stands in for ${name}, which the harness doesn't have.\n`,
    );
  }
  modules.forEach((module, index) => {
    const folder = variantFolder(index);
    for (const [rel, text] of module.files) files.set(path.posix.join(folder, rel), text);
    const hosted = withPreviewHost(module, view);
    if (hosted !== undefined) files.set(path.posix.join(folder, module.entry), hosted);
    files.set(path.posix.join(folder, ENTRY_FILE), entryFile(hosted === undefined ? view : PREVIEW_HOST));
    if (module.stubTypes.size > 0)
      files.set(path.posix.join(folder, STUBS_FILE), stubsFile(module.stubTypes));
  });
  return files;
}

/** The entry file with a host view built from its preview appended, when it has a preview Codual can use. */
function withPreviewHost(module: ModulePlan, view: string): string | undefined {
  const source = module.files.get(module.entry);
  if (source === undefined) return undefined;
  const preview = previewOf(source, view);
  if (preview === undefined || "unusable" in preview) return undefined;
  const state = preview.state.map((line) => `    ${line}\n`).join("");
  return `${source}\n\nstruct ${PREVIEW_HOST}: View {\n${state}    var body: some View {${preview.body}}\n}\n`;
}

/** The view type a job renders: its `component`, or for "default", the type named after the entry file. */
export function viewName(entry: string, component: string): string {
  const name = component === "default" ? path.posix.basename(entry, ".swift") : component;
  if (!SWIFT_IDENTIFIER.test(name))
    throw new Error(`${name} is not a Swift type name; pass the view as component.`);
  return name;
}

export const isSwiftIdentifier = (name: string) => SWIFT_IDENTIFIER.test(name);

function manifest(variants: number, stubModules: readonly string[]): string {
  const modules = Array.from({ length: variants }, (_, index) => variantModule(index));
  const stubs = stubModules.map((name) => `        .target(name: "${name}", path: "Stubs/${name}"),`);
  const variantTargets = modules.map(
    (name) => `        .target(name: "${name}", dependencies: ${swiftArray(stubModules)}),`,
  );
  return [
    "// swift-tools-version:5.9",
    "import PackageDescription",
    "",
    "let package = Package(",
    `    name: "${PACKAGE_FOLDER}",`,
    "    platforms: [.iOS(.v17)],",
    `    products: [.library(name: "${SCREENS_MODULE}", targets: ["${SCREENS_MODULE}"])],`,
    "    targets: [",
    `        .target(name: "${SCREENS_MODULE}", dependencies: ${swiftArray(modules)}),`,
    ...variantTargets,
    ...stubs,
    "    ]",
    ")",
    "",
  ].join("\n");
}

const swiftArray = (names: readonly string[]) => `[${names.map((name) => `"${name}"`).join(", ")}]`;

/** The registry the host app asks for a variant's screen by its id. */
function screensFile(modules: readonly ModulePlan[]): string {
  const imports = modules.map((_, index) => `import ${variantModule(index)}`);
  const cases = modules.map(
    (module, index) => `    case ${JSON.stringify(module.id)}: ${variantModule(index)}.variantsScreen()`,
  );
  return [
    "import SwiftUI",
    ...imports,
    "",
    "public func screen(_ id: String) -> AnyView? {",
    "    switch id {",
    ...cases,
    "    default: nil",
    "    }",
    "}",
    "",
  ].join("\n");
}

function entryFile(view: string): string {
  return `import SwiftUI\n\npublic func variantsScreen() -> AnyView { AnyView(${view}()) }\n`;
}

/**
 * A stand-in for each missing type: a view that shows the content it wraps, or a box labeled with its name.
 * It covers the common case, a component the job didn't carry; anything used another way stays a compile error.
 */
function stubsFile(types: ReadonlySet<string>): string {
  const stubs = [...types]
    .sort()
    .map((name) =>
      [
        `struct ${name}: View {`,
        "    private let content: AnyView?",
        "    init() { content = nil }",
        "    init<Content: View>(@ViewBuilder content: () -> Content) { self.content = AnyView(content()) }",
        `    var body: some View { content ?? AnyView(VariantsPlaceholder(name: ${JSON.stringify(name)})) }`,
        "}",
      ].join("\n"),
    );
  return [
    "import SwiftUI",
    "",
    "private struct VariantsPlaceholder: View {",
    "    let name: String",
    "    var body: some View {",
    "        RoundedRectangle(cornerRadius: 8)",
    "            .fill(Color.secondary.opacity(0.15))",
    "            .overlay(Text(name).font(.caption).foregroundStyle(.secondary))",
    "    }",
    "}",
    "",
    ...stubs.flatMap((stub) => [stub, ""]),
  ].join("\n");
}
