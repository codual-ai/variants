import { createHash } from "node:crypto";
import path from "node:path";
import { ALL_NAMES, type ImportedNames, importedNames } from "./imports.js";

/** Files that stand in for what the screen imports but the job doesn't carry. */
export interface StubPlan {
  /** Stub modules and placeholder images written among the screen's files, path to contents. */
  screenFiles: Map<string, string | Uint8Array>;
  /** Stub modules for packages the harness doesn't provide, specifier to module text. */
  packages: Map<string, string>;
}

const CODE_FILE = /\.(tsx?|jsx?|mjs|cjs)$/;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|bmp)$/i;
const OTHER_ASSET = /\.(ttf|otf|woff2?|mp3|mp4|wav|json|svg|lottie)$/i;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
// How React Native on iOS looks a module up, so the harness agrees with Metro about what is missing.
const RESOLVE_SUFFIXES = [".ios", ".native", ""].flatMap((platform) =>
  [".tsx", ".ts", ".jsx", ".js", ".mjs", ".cjs"].map((extension) => platform + extension),
);
const FAKE_MODULE = "variants-harness/fake";
// The smallest valid PNG: one transparent pixel.
const PLACEHOLDER_PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);

export interface StubInput {
  /** The files one variant renders: the screen's files with the variant's changes on top. */
  sources: ReadonlyArray<readonly [string, string]>;
  aliases: Readonly<Record<string, string>>;
  /** Packages the harness installs; any other package is stubbed. */
  provided: ReadonlySet<string>;
}

/**
 * Plans a stub for every import that leads outside the files: app modules the caller didn't send and
 * packages the harness doesn't have. Each stub exports exactly the names its importers use, including names
 * read through a barrel file's `export * from` (one level deep).
 */
export function planStubs({ sources, aliases, provided }: StubInput): StubPlan {
  const paths = new Set(sources.map(([file]) => file));
  const screenModules: ImportedNames = new Map();
  const packageModules: ImportedNames = new Map();
  const screenFiles = new Map<string, string | Uint8Array>();
  const importsOfFile: ImportedNames = new Map();
  const starExports: Array<{ barrel: string; stubs: ImportedNames; key: string }> = [];
  for (const [file, text] of sources) {
    if (!CODE_FILE.test(file)) continue;
    for (const [specifier, names] of importedNames(text)) {
      const target = localTarget(file, specifier, aliases);
      const resolved = target === undefined ? undefined : resolveFile(target, paths);
      let stubs: ImportedNames | undefined;
      let key = specifier;
      if (target === undefined) {
        if (!provided.has(packageName(specifier))) stubs = packageModules;
      } else if (resolved !== undefined) {
        merge(importsOfFile, resolved, names);
      } else {
        const stub = stubFor(file, specifier, target);
        if (typeof stub !== "string") screenFiles.set(stub.path, stub.contents);
        else [stubs, key] = [screenModules, stub];
      }
      if (stubs === undefined) continue;
      merge(stubs, key, names);
      if (names.has(ALL_NAMES)) starExports.push({ barrel: file, stubs, key });
    }
  }
  for (const { barrel, stubs, key } of starExports) merge(stubs, key, importsOfFile.get(barrel) ?? new Map());
  for (const [file, names] of screenModules) screenFiles.set(file, stubModule(names));
  const packages = new Map([...packageModules].map(([specifier, names]) => [specifier, stubModule(names)]));
  return { screenFiles, packages };
}

/** Where a relative or aliased import points among the files, or undefined for a package. */
export function localTarget(importer: string, specifier: string, aliases: Readonly<Record<string, string>>) {
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
    if (target === ".." || target.startsWith("../")) {
      throw new Error(`${importer} imports ${specifier}, which is outside the screen's files.`);
    }
    return target;
  }
  const prefix = Object.keys(aliases)
    .filter((alias) => specifier.startsWith(alias))
    .sort((a, b) => b.length - a.length)[0];
  if (prefix === undefined) return undefined;
  return path.posix.normalize(`${aliases[prefix]}${specifier.slice(prefix.length)}`);
}

/** Resolves a target using the same file and platform suffixes as the preview harness. */
export function resolveFile(target: string, paths: ReadonlySet<string>): string | undefined {
  const candidates = [
    target,
    ...RESOLVE_SUFFIXES.flatMap((suffix) => [target + suffix, `${target}/index${suffix}`]),
  ];
  return candidates.find((candidate) => paths.has(candidate));
}

/** The stub module's path for a missing app module, or the placeholder file for a missing image. */
function stubFor(importer: string, specifier: string, target: string) {
  if (IMAGE_FILE.test(target)) return { path: target, contents: PLACEHOLDER_PNG };
  if (OTHER_ASSET.test(target)) {
    throw new Error(`${importer} imports ${specifier}; add that file to the job, since it can't be stubbed.`);
  }
  return CODE_FILE.test(target) ? target : `${target}.js`;
}

const UNSAFE_FILE_CHARS = /[^\w.-]+/g;

/** A readable, collision-free file name for a package's stub, such as `expo-router-3f2a9c1b.js`. */
export function stubFileName(specifier: string): string {
  const hash = createHash("sha256").update(specifier).digest("hex").slice(0, 8);
  return `${specifier.replace(UNSAFE_FILE_CHARS, "-").replace(/^-+/, "")}-${hash}.js`;
}

/** The package stubs as files for the harness's `stubs/` folder. */
export function packageStubFiles(plan: StubPlan): Map<string, string> {
  return new Map([...plan.packages].map(([specifier, text]) => [stubFileName(specifier), text]));
}

function merge(into: ImportedNames, key: string, names: ReadonlyMap<string, string>) {
  const merged = into.get(key) ?? new Map<string, string>();
  for (const [name, local] of names) if (!merged.has(name)) merged.set(name, local);
  into.set(key, merged);
}

/** The package an import specifier belongs to: `@scope/name` or `name`. */
function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}

/**
 * A module that exports a fake for each name; the default export is named after its local binding, so a
 * default imported as `Header` acts as a component. Renamed exports keep reserved words (`delete`) valid.
 */
export function stubModule(names: ReadonlyMap<string, string>): string {
  const lines = [`import { fake } from ${JSON.stringify(FAKE_MODULE)};`];
  lines.push(`export default fake(${JSON.stringify(names.get("default") ?? "default")});`);
  const exported = [...names.keys()].filter((name) => name !== "default" && IDENTIFIER.test(name)).sort();
  exported.forEach((name, index) => {
    lines.push(`const stub${index} = fake(${JSON.stringify(name)});`, `export { stub${index} as ${name} };`);
  });
  return `${lines.join("\n")}\n`;
}
