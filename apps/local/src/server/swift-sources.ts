import path from "node:path";
import { swiftCodeOnly } from "@codual/variants-render";
import { type FileChanges, git } from "@codual/variants-runner";
import { fileAt } from "./repo.js";

const KINDS = "class|struct|enum|actor|protocol|typealias|extension";
const DECLARATION_GREP = `\\b(${KINDS})[[:space:]]+[A-Za-z_][A-Za-z0-9_]*`;
const DECLARATION = new RegExp(`\\b(${KINDS})\\s+([A-Za-z_][A-Za-z0-9_]*)`, "g");
const NOT_A_NAME: ReadonlySet<string> = new Set(["func", "var", "let", "case", "subscript", "init"]);
const TYPE_NAME = /\b[A-Z][A-Za-z0-9_]*\b/g;
// Code the app builds but doesn't ship, or someone else's: never carried into a preview.
const NOT_APP_CODE = /^(?:pods|carthage|deriveddata|build|\.build|\.swiftpm|vendor)$/i;
const TESTS = /(?:^t|T)ests?$/;
const APP_ENTRY = /^\s*@main\b/m;
// How far to follow types from the screen's files, and how many files to carry at most.
const MAX_DEPTH = 4;
const MAX_CARRIED = 40;
// Previews come from a few commits at a time: the original's and its variants'.
const MAX_INDEXES = 8;
const GREP_NO_MATCH = 1;

/** Where each type name is declared, and where it is extended; from text that may be a comment or a string. */
interface Index {
  declaring: Map<string, Set<string>>;
  extending: Map<string, Set<string>>;
}

/** What a file declares and extends, read from its code only. */
interface FileDeclarations {
  types: Set<string>;
  /** Types declared outside any other, which two files in one module can't both declare. */
  topLevel: Set<string>;
  extended: Set<string>;
}

export interface SwiftSources {
  repo: string;
  commit: string;
  /** The screen's files, which win over any file carried. */
  files: Readonly<Record<string, string>>;
  /** Changes over `commit` not committed yet. */
  drafted: FileChanges;
}

const indexes = new Map<string, Promise<Index>>();

/**
 * The app's own Swift files that declare the types the screen's files use, and extend those the app declares,
 * followed through what those files use in turn, so the preview builds with the real types. One file declares each
 * type; what isn't found is left to be stubbed.
 */
export async function carriedSwift(sources: SwiftSources): Promise<Record<string, string>> {
  const { repo, commit, files, drafted } = sources;
  const committed = await committedIndex(repo, commit);
  const draftedIndex = indexOf(
    [...drafted].flatMap(([rel, text]) => (text === null ? [] : declarationLines(rel, swiftCodeOnly(text)))),
  );
  const candidates = (kind: keyof Index, name: string) => [
    ...[...(committed[kind].get(name) ?? [])].filter((rel) => !drafted.has(rel)),
    ...(draftedIndex[kind].get(name) ?? []),
  ];

  const carried: Record<string, string> = {};
  let count = 0;
  const declared = new Set<string>();
  const topLevel = new Set<string>();
  const basenames = new Set<string>();
  const take = (rel: string, found: FileDeclarations) => {
    for (const name of found.types) declared.add(name);
    for (const name of found.topLevel) topLevel.add(name);
    basenames.add(path.posix.basename(rel).toLowerCase());
  };
  for (const [rel, text] of Object.entries(files)) take(rel, declarationsIn(swiftCodeOnly(text)));

  /** Carries the file if it's app code that `fits` and redeclares nothing; its code, when carried. */
  const carry = async (rel: string, fits: (found: FileDeclarations) => boolean) => {
    if (
      rel in files ||
      rel in carried ||
      !isAppCode(rel) ||
      basenames.has(path.posix.basename(rel).toLowerCase())
    )
      return undefined;
    const text = drafted.has(rel) ? (drafted.get(rel) ?? undefined) : await fileAt(repo, commit, rel);
    if (text === undefined) return undefined;
    const code = swiftCodeOnly(text);
    const found = declarationsIn(code);
    if (!fits(found) || APP_ENTRY.test(code) || [...found.topLevel].some((name) => topLevel.has(name)))
      return undefined;
    carried[rel] = text;
    count += 1;
    take(rel, found);
    return code;
  };

  const seen = new Set<string>();
  let frontier = Object.values(files).map(swiftCodeOnly);
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const name of new Set(frontier.flatMap((code) => code.match(TYPE_NAME) ?? []))) {
      if (seen.has(name)) continue;
      seen.add(name);
      for (const rel of declared.has(name) ? [] : candidates("declaring", name)) {
        if (count >= MAX_CARRIED) return carried;
        const code = await carry(rel, (found) => found.types.has(name));
        if (code === undefined) continue;
        next.push(code);
        break;
      }
      // An extension of a type the app doesn't declare (View, Color, String) serves every screen; it's left out.
      if (!declared.has(name)) continue;
      for (const rel of candidates("extending", name)) {
        if (count >= MAX_CARRIED) return carried;
        const code = await carry(rel, (found) => found.extended.has(name));
        if (code !== undefined) next.push(code);
      }
    }
    frontier = next;
  }
  return carried;
}

/** The committed Swift files' declarations at `commit`, read once per commit. */
function committedIndex(repo: string, commit: string): Promise<Index> {
  const key = `${repo}\0${commit}`;
  const cached = indexes.get(key);
  if (cached !== undefined) return cached;
  const index = grepDeclarations(repo, commit);
  indexes.set(key, index);
  index.catch(() => indexes.delete(key));
  for (const oldest of indexes.keys()) if (indexes.size > MAX_INDEXES) indexes.delete(oldest);
  return index;
}

async function grepDeclarations(repo: string, commit: string): Promise<Index> {
  const args = ["grep", "-I", "-z", "-o", "-E", DECLARATION_GREP, commit, "--", "*.swift"];
  const out = await git(repo, args).catch((error: unknown) => {
    if (exitCode(error) === GREP_NO_MATCH) return "";
    throw error;
  });
  return indexOf(
    out.split("\n").flatMap((line) => {
      const [where, match] = line.split("\0");
      const rel = where?.slice(commit.length + 1);
      return rel === undefined || match === undefined ? [] : declarationLines(rel, match);
    }),
  );
}

const declarationLines = (rel: string, code: string) =>
  [...code.matchAll(DECLARATION)].map(([, kind, name]) => ({ rel, kind, name }));

function indexOf(
  found: readonly { rel: string; kind: string | undefined; name: string | undefined }[],
): Index {
  const index: Index = { declaring: new Map(), extending: new Map() };
  for (const { rel, kind, name } of found) {
    if (kind === undefined || name === undefined || NOT_A_NAME.has(name)) continue;
    const map = kind === "extension" ? index.extending : index.declaring;
    map.set(name, (map.get(name) ?? new Set()).add(rel));
  }
  return index;
}

function declarationsIn(code: string): FileDeclarations {
  const found: FileDeclarations = { types: new Set(), topLevel: new Set(), extended: new Set() };
  let depth = 0;
  let at = 0;
  for (const match of code.matchAll(DECLARATION)) {
    const [, kind, name] = match;
    for (; at < match.index; at += 1) depth += code[at] === "{" ? 1 : code[at] === "}" ? -1 : 0;
    if (kind === undefined || name === undefined || NOT_A_NAME.has(name)) continue;
    if (kind === "extension") found.extended.add(name);
    else {
      found.types.add(name);
      if (depth === 0) found.topLevel.add(name);
    }
  }
  return found;
}

function exitCode(error: unknown): unknown {
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause ? cause.code : undefined;
}

const isAppCode = (rel: string) =>
  rel.endsWith(".swift") &&
  !rel
    .split("/")
    .slice(0, -1)
    .some((folder) => NOT_APP_CODE.test(folder) || TESTS.test(folder));
