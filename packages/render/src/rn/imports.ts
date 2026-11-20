/** For each module a source file imports: the names it reads, each mapped to its local name. */
export type ImportedNames = Map<string, Map<string, string>>;

const MAX_CLAUSE = 2_000;
const SPECIFIER = `(['"])([^'"\\n]{1,500})\\`;
// Import and export clauses hold only names, commas, braces and `*`, so a clause can't run on into code.
const CLAUSE = `([\\w$\\s,*{}]{0,${MAX_CLAUSE}}?)`;
const IMPORT_FROM = new RegExp(`\\bimport\\s${CLAUSE}\\bfrom\\s*${SPECIFIER}2`, "g");
const EXPORT_FROM = new RegExp(`\\bexport\\s${CLAUSE}\\bfrom\\s*${SPECIFIER}2`, "g");
const BARE_IMPORT = new RegExp(`\\bimport\\s*${SPECIFIER}1`, "g");
const DYNAMIC_IMPORT = new RegExp(`\\bimport\\s*\\(\\s*${SPECIFIER}1\\s*\\)`, "g");
const REQUIRE = new RegExp(
  `(?:\\b(?:const|let|var)\\s*\\{([^}]{0,${MAX_CLAUSE}})\\}\\s*=\\s*)?\\brequire\\s*\\(\\s*${SPECIFIER}2\\s*\\)`,
  "g",
);
const NAMESPACE = /\*\s*as\s+([A-Za-z_$][\w$]*)/;
const BRACES = /\{([^}]*)\}/;
const LEADING_DEFAULT = /^([A-Za-z_$][\w$]*)\s*(?:,|$)/;
const TYPE_ONLY = /^type\s/;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const RENAME = /\s+as\s+|\s*:\s*/;

/** The name recorded for `export * from`, whose names only the barrel's importers know. */
export const ALL_NAMES = "*";

/** Reads the modules a JavaScript or TypeScript file imports, ignoring comments and type-only imports. */
export function importedNames(source: string): ImportedNames {
  const code = withoutComments(source);
  const found: ImportedNames = new Map();
  const use = (specifier: string) => {
    const names = found.get(specifier) ?? new Map<string, string>();
    found.set(specifier, names);
    return names;
  };
  const namespaces = new Map<string, Map<string, string>>();
  for (const [, clause = "", , specifier = ""] of code.matchAll(IMPORT_FROM)) {
    if (!TYPE_ONLY.test(clause.trim())) readImportClause(clause.trim(), use(specifier), namespaces);
  }
  readNamespaceMembers(code, namespaces);
  for (const [, clause = "", , specifier = ""] of code.matchAll(EXPORT_FROM)) {
    const trimmed = clause.trim();
    if (trimmed.startsWith("*")) use(specifier).set(ALL_NAMES, ALL_NAMES);
    else if (!TYPE_ONLY.test(trimmed)) readBraces(clause, use(specifier));
  }
  for (const [, , specifier = ""] of code.matchAll(BARE_IMPORT)) use(specifier);
  for (const [, , specifier = ""] of code.matchAll(DYNAMIC_IMPORT)) use(specifier).set("default", "default");
  for (const [, destructured, , specifier = ""] of code.matchAll(REQUIRE)) {
    const names = use(specifier);
    if (destructured === undefined) names.set("default", "default");
    else readBraces(`{${destructured}}`, names);
  }
  return found;
}

function readImportClause(
  clause: string,
  names: Map<string, string>,
  namespaces: Map<string, Map<string, string>>,
) {
  const leading = LEADING_DEFAULT.exec(clause)?.[1];
  if (leading !== undefined) names.set("default", leading);
  const namespace = NAMESPACE.exec(clause)?.[1];
  if (namespace !== undefined) namespaces.set(namespace, names);
  readBraces(clause, names);
}

/** A namespace import exposes whatever the file reads from it, so collect every `namespace.name` in one pass. */
function readNamespaceMembers(code: string, namespaces: Map<string, Map<string, string>>) {
  if (namespaces.size === 0) return;
  const alternatives = [...namespaces.keys()].map(escapeIdentifier).join("|");
  for (const [, namespace = "", member = ""] of code.matchAll(
    new RegExp(`\\b(${alternatives})\\.([A-Za-z_$][\\w$]*)`, "g"),
  )) {
    namespaces.get(namespace)?.set(member, member);
  }
}

function readBraces(clause: string, names: Map<string, string>) {
  const inner = BRACES.exec(clause)?.[1];
  if (inner === undefined) return;
  for (const part of inner.split(",")) {
    const entry = part.trim();
    if (entry === "" || TYPE_ONLY.test(entry)) continue;
    const [imported = "", local = imported] = entry.split(RENAME).map((name) => name.trim());
    if (IDENTIFIER.test(imported) && IDENTIFIER.test(local)) names.set(imported, local);
  }
}

const escapeIdentifier = (text: string) => text.replace(/[$]/g, "\\$");

// Code just before a string, without comments and with whitespace collapsed; enough to hold `require (`.
const RECENT_CODE_CHARS = 16;
const SPECIFIER_BEFORE = /(?:\bfrom|\bimport|\brequire ?\(|\bimport ?\() ?$/;
const WHITESPACE = /\s/;
const blank = (literal: string) =>
  literal.length < 2 ? literal : `${literal[0]}${" ".repeat(literal.length - 2)}${literal.at(-1)}`;

/** Blanks out comments and every string that isn't a module specifier, so neither is read as an import. */
function withoutComments(source: string): string {
  let out = "";
  // Significant code before the current position, so a comment between `from` and its string doesn't hide it.
  let recent = "";
  const remember = (text: string) => {
    if (text === " " && recent.endsWith(" ")) return;
    recent = (recent + text).slice(-RECENT_CODE_CHARS);
  };
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", index);
      index = end === -1 ? source.length : end;
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += source.slice(index, stop).replace(/[^\n]/g, " ");
      remember(" ");
      index = stop;
    } else if (char === "'" || char === '"' || char === "`") {
      const stop = stringEnd(source, index);
      const literal = source.slice(index, stop);
      // Only a module specifier is kept, so text such as "import x from './y'" in a label isn't read.
      out += SPECIFIER_BEFORE.test(recent) ? literal : blank(literal);
      // Stands in for the string, so the next string isn't taken for a specifier too.
      remember('""');
      index = stop;
    } else {
      out += char;
      remember(WHITESPACE.test(char ?? "") ? " " : (char ?? ""));
      index += 1;
    }
  }
  return out;
}

/** The index just past the string or template literal that starts at `start`. */
function stringEnd(source: string, start: number): number {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") index += 2;
    else if (char === quote) return index + 1;
    else if (char === "\n" && quote !== "`") return index;
    else index += 1;
  }
  return source.length;
}
