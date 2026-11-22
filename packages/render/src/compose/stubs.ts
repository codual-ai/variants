import { type KotlinFile, readKotlin } from "./kotlin-source.js";

/** The kinds of resource that get a placeholder, and the folder each placeholder file goes in. */
const RESOURCE_KINDS = ["string", "plurals", "color", "dimen", "drawable", "mipmap"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** For each R class the screen uses (by package), the resource names it reads, by kind. */
export type ResourceNeeds = Map<string, Map<ResourceKind, Set<string>>>;

export interface KotlinStubPlan {
  /** Stub sources for missing types, path to text. */
  files: Map<string, string>;
  resources: ResourceNeeds;
}

// What the harness compiles against; an import from here that doesn't exist is the compiler's to report.
const PROVIDED = ["android.", "androidx.", "java.", "kotlin.", "kotlinx.coroutines."];
const FILE_RESOURCE = /^[a-z][a-z0-9_]*$/;

const isResourceKind = (kind: string): kind is ResourceKind =>
  (RESOURCE_KINDS as readonly string[]).includes(kind);
const escapeRegExp = (text: string) => text.replace(/[$.]/g, "\\$&");

/**
 * Plans stand-ins for what the screen's Kotlin files use but the job doesn't carry: placeholder resources
 * for each R class it reads, and an empty interface for each missing type it only names as a type. Any
 * other missing import can't be faked safely in Kotlin, so it is reported, and the whole plan throws.
 */
export function planKotlinStubs(sources: ReadonlyArray<readonly [string, string]>): KotlinStubPlan {
  const parsed = sources
    .filter(([file]) => file.endsWith(".kt"))
    .map(([file, text]) => [file, readKotlin(text)] as const);
  const packages = new Set(parsed.map(([, kotlin]) => kotlin.packageName));
  const plan: KotlinStubPlan = { files: new Map(), resources: new Map() };
  const problems: string[] = [];
  for (const [file, kotlin] of parsed) {
    const rClasses = new Map<string, string>();
    for (const { path, local, star } of kotlin.imports) {
      if (PROVIDED.some((prefix) => path.startsWith(prefix))) continue;
      const parts = path.split(".");
      const name = parts.at(-1) ?? path;
      const packageName = packageOf(parts, star);
      if (!star && name === "R") rClasses.set(local, packageName);
      else if (packages.has(packageName)) continue;
      else if (
        !star &&
        /^[A-Z]/.test(name) &&
        packageName === parts.slice(0, -1).join(".") &&
        namedOnlyAsType(kotlin, local)
      ) {
        plan.files.set(`${[...parts.slice(0, -1), name].join("/")}.kt`, interfaceStub(packageName, name));
      } else {
        problems.push(
          `${file} imports ${path}${star ? ".*" : ""}, which isn't among the files; add it, or a stand-in for it, to the job.`,
        );
      }
    }
    // Code in an R class's own package reads it without an import, unless it imports another R (android.R).
    const importsR = kotlin.imports.some((entry) => entry.local === "R");
    if (!importsR && kotlin.packageName !== "") rClasses.set("R", kotlin.packageName);
    for (const [local, packageName] of rClasses) {
      collectResources(file, kotlin.code, local, plan.resources, packageName, problems);
    }
  }
  if (problems.length > 0) throw new Error(problems.join(" "));
  return plan;
}

/** The package an import reads from: the parts before its first capitalized one (`a.b.C.D` → `a.b`). */
function packageOf(parts: readonly string[], star: boolean): string {
  const firstType = parts.findIndex((part) => /^[A-Z]/.test(part));
  if (firstType !== -1) return parts.slice(0, firstType).join(".");
  return (star ? parts : parts.slice(0, -1)).join(".");
}

/** True when the file never calls, constructs, annotates with or reads a member of `local`. */
function namedOnlyAsType(kotlin: KotlinFile, local: string): boolean {
  const name = escapeRegExp(local);
  return !new RegExp(`(?<![\\w.])${name}\\s*[.(]|@${name}\\b`).test(kotlin.code);
}

const interfaceStub = (packageName: string, name: string) =>
  `${packageName === "" ? "" : `package ${packageName}\n\n`}// A stand-in Variance made: the screen names this type but the job doesn't carry it.\ninterface ${name}\n`;

function collectResources(
  file: string,
  code: string,
  local: string,
  needs: ResourceNeeds,
  packageName: string,
  problems: string[],
) {
  const reads = code.matchAll(new RegExp(`(?<![\\w.])${escapeRegExp(local)}\\.(\\w+)\\.(\\w+)`, "g"));
  for (const [, kind = "", name = ""] of reads) {
    if (!isResourceKind(kind)) {
      problems.push(
        `${file} reads ${local}.${kind}.${name}; only strings, plurals, colors, dimensions, drawables and mipmaps get placeholders, so add that resource's package to the job.`,
      );
      continue;
    }
    if ((kind === "drawable" || kind === "mipmap") && !FILE_RESOURCE.test(name)) {
      problems.push(`${file} reads ${local}.${kind}.${name}, which isn't a valid resource file name.`);
      continue;
    }
    const kinds = needs.get(packageName) ?? new Map<ResourceKind, Set<string>>();
    needs.set(packageName, kinds);
    const names = kinds.get(kind) ?? new Set<string>();
    kinds.set(kind, names.add(name));
  }
}

/** Merges each plan's resource needs into one, since every variant module shares the resource modules. */
export function mergeResources(all: Iterable<ResourceNeeds>): ResourceNeeds {
  const merged: ResourceNeeds = new Map();
  for (const needs of all) {
    for (const [packageName, kinds] of needs) {
      const into = merged.get(packageName) ?? new Map<ResourceKind, Set<string>>();
      merged.set(packageName, into);
      for (const [kind, names] of kinds) into.set(kind, new Set([...(into.get(kind) ?? []), ...names]));
    }
  }
  return merged;
}

// A transparent 24 dp square: where the app has an image, the render keeps its space but shows nothing.
const PLACEHOLDER_VECTOR = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#00000000" android:pathData="M0,0h24v24h-24z" />
</vector>
`;

/** A readable placeholder for a string resource: `restore_purchases` reads "Restore purchases". */
const placeholderText = (name: string) => {
  const words = name.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The placeholder resource files for one R class, path (under `res/`) to contents. */
export function resourceFiles(kinds: ReadonlyMap<ResourceKind, ReadonlySet<string>>): Map<string, string> {
  const files = new Map<string, string>();
  const values: string[] = [];
  const sorted = (kind: ResourceKind) => [...(kinds.get(kind) ?? [])].sort();
  for (const name of sorted("string"))
    values.push(`<string name="${name}">${placeholderText(name)}</string>`);
  for (const name of sorted("plurals")) {
    values.push(`<plurals name="${name}"><item quantity="other">${placeholderText(name)}</item></plurals>`);
  }
  for (const name of sorted("color")) values.push(`<color name="${name}">#FF9E9E9E</color>`);
  for (const name of sorted("dimen")) values.push(`<dimen name="${name}">8dp</dimen>`);
  if (values.length > 0) {
    const body = values.map((line) => `    ${line}`).join("\n");
    files.set(
      "values/placeholders.xml",
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${body}\n</resources>\n`,
    );
  }
  for (const kind of ["drawable", "mipmap"] as const) {
    for (const name of sorted(kind)) files.set(`${kind}/${name}.xml`, PLACEHOLDER_VECTOR);
  }
  return files;
}
