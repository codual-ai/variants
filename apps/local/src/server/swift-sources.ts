import path from "node:path";
import { swiftCodeOnly } from "@codual/variants-render";
import { type FileChanges, git } from "@codual/variants-runner";
import { fileAt } from "./repo.js";

const KINDS = "class|struct|enum|actor|protocol|typealias|extension";
// The same declaration, in git grep's POSIX syntax. POSIX has no `\b`, and newer git (2.54, on macOS 27) matches
// nothing with it, so the start of a word is the line's start or a character that can't be in a name.
const DECLARATION_GREP = `(^|[^A-Za-z0-9_])(${KINDS})[[:space:]]+[A-Za-z_][A-Za-z0-9_]*`;
const DECLARATION = new RegExp(`\\b(${KINDS})\\s+([A-Za-z_][A-Za-z0-9_]*)`, "g");
// `class func`, `class var`: a modifier, not a declaration.
const NOT_A_NAME: ReadonlySet<string> = new Set(["func", "var", "let", "case", "subscript", "init"]);
const TYPE_NAME = /\b[A-Z][A-Za-z0-9_]*\b/g;
// Code the app builds but doesn't ship, or someone else's: never carried into a preview.
const NOT_APP_FOLDER = /^(?:pods|carthage|deriveddata|build|\.build|\.swiftpm|vendor)$/i;
const TEST_FOLDER = /(?:^t|T)ests?$/;
const APP_ENTRY = /^\s*@main\b/m;
// How far to follow types from the screen's files, and how many files to carry at most.
const MAX_DEPTH = 4;
const MAX_CARRIED = 40;
// Previews come from a few commits at a time: the original's and its variants'.
const MAX_INDEXES = 8;
const GREP_NO_MATCH = 1;

/** The files that declare, and that extend, each type name; from text that may be a comment or a string. */
interface Index {
  declaring: Map<string, Set<string>>;
  extending: Map<string, Set<string>>;
}

/** What a file declares and extends, read from its code only. */
interface FileDeclarations {
  /** Types declared outside any other: the only ones a bare name refers to from another file. */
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
  const carrier = new Carrier(sources, await committedIndex(sources.repo, sources.commit));
  const seen = new Set<string>();
  let frontier = Object.values(sources.files).map(swiftCodeOnly);
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0 && !carrier.isFull; depth += 1) {
    const next: string[] = [];
    for (const name of new Set(frontier.flatMap((code) => code.match(TYPE_NAME) ?? []))) {
      if (seen.has(name)) continue;
      seen.add(name);
      next.push(...(await carrier.carryType(name)));
    }
    frontier = next;
  }
  return Object.fromEntries(carrier.carried);
}

/** The files carried so far, and what they and the screen's files declare. */
class Carrier {
  readonly carried = new Map<string, string>();
  readonly #topLevel = new Set<string>();
  // Swift can't build two files with one name in a module.
  readonly #basenames = new Set<string>();
  readonly #draftedIndex: Index;

  constructor(
    private readonly sources: SwiftSources,
    private readonly committed: Index,
  ) {
    this.#draftedIndex = indexOf(
      [...sources.drafted].flatMap(([rel, text]) => (text === null ? [] : [[rel, swiftCodeOnly(text)]])),
    );
    for (const [rel, text] of Object.entries(sources.files))
      this.#take(rel, declarationsIn(swiftCodeOnly(text)));
  }

  get isFull(): boolean {
    return this.carried.size >= MAX_CARRIED;
  }

  /** Carries a file declaring the type, if none does yet, then the files extending it; returns their code. */
  async carryType(name: string): Promise<string[]> {
    const codes: string[] = [];
    const declaring = this.#topLevel.has(name) ? [] : this.#candidates("declaring", name);
    for (const rel of declaring) {
      const code = await this.#carry(rel, (found) => found.topLevel.has(name));
      if (code === undefined) continue;
      codes.push(code);
      break;
    }
    // An extension of a type the app doesn't declare (View, Color, String) serves every screen; it's left out.
    if (!this.#topLevel.has(name)) return codes;
    for (const rel of this.#candidates("extending", name)) {
      const code = await this.#carry(rel, (found) => found.extended.has(name));
      if (code !== undefined) codes.push(code);
    }
    return codes;
  }

  /** The committed files naming the type, unless drafted over, then the drafted ones. */
  #candidates(kind: keyof Index, name: string): string[] {
    const committed = [...(this.committed[kind].get(name) ?? [])].filter(
      (rel) => !this.sources.drafted.has(rel),
    );
    return [...committed, ...(this.#draftedIndex[kind].get(name) ?? [])];
  }

  /** Carries the file if it's new app code that `fits` and redeclares nothing; its code, when carried. */
  async #carry(rel: string, fits: (found: FileDeclarations) => boolean): Promise<string | undefined> {
    if (this.isFull || rel in this.sources.files || this.carried.has(rel)) return undefined;
    if (!isAppCode(rel) || this.#basenames.has(basenameOf(rel))) return undefined;
    const { repo, commit, drafted } = this.sources;
    const text = drafted.has(rel) ? (drafted.get(rel) ?? undefined) : await fileAt(repo, commit, rel);
    if (text === undefined) return undefined;
    const code = swiftCodeOnly(text);
    const found = declarationsIn(code);
    if (!fits(found) || APP_ENTRY.test(code) || [...found.topLevel].some((name) => this.#topLevel.has(name)))
      return undefined;
    this.carried.set(rel, text);
    this.#take(rel, found);
    return code;
  }

  #take(rel: string, found: FileDeclarations) {
    for (const name of found.topLevel) this.#topLevel.add(name);
    this.#basenames.add(basenameOf(rel));
  }
}

/** The committed Swift files' declarations at `commit`, read once per commit. */
function committedIndex(repo: string, commit: string): Promise<Index> {
  const key = `${repo}\0${commit}`;
  const cached = indexes.get(key);
  if (cached !== undefined) return cached;
  const index = grepDeclarations(repo, commit);
  indexes.set(key, index);
  index.catch(() => indexes.delete(key));
  const [oldest] = indexes.keys();
  if (indexes.size > MAX_INDEXES && oldest !== undefined) indexes.delete(oldest);
  return index;
}

async function grepDeclarations(repo: string, commit: string): Promise<Index> {
  const args = ["grep", "-I", "-z", "-o", "-E", DECLARATION_GREP, commit, "--", "*.swift"];
  const out = await git(repo, args).catch((error: unknown) => {
    if (gitExitCode(error) === GREP_NO_MATCH) return "";
    throw error;
  });
  // Each line is `<commit>:<path>\0<match>`.
  const matches = out.split("\n").flatMap((line): [string, string][] => {
    const [location, match] = line.split("\0");
    const rel = location?.slice(commit.length + 1);
    return rel === undefined || match === undefined ? [] : [[rel, match]];
  });
  return indexOf(matches);
}

/** Each type `code` declares or extends, and where its declaration starts. */
function declarationsOf(code: string): { kind: string; name: string; at: number }[] {
  return [...code.matchAll(DECLARATION)].flatMap((match) => {
    const [, kind, name] = match;
    return kind === undefined || name === undefined || NOT_A_NAME.has(name)
      ? []
      : [{ kind, name, at: match.index }];
  });
}

function indexOf(codeByFile: readonly [rel: string, code: string][]): Index {
  const index: Index = { declaring: new Map(), extending: new Map() };
  for (const [rel, code] of codeByFile)
    for (const { kind, name } of declarationsOf(code)) {
      const map = kind === "extension" ? index.extending : index.declaring;
      map.set(name, (map.get(name) ?? new Set()).add(rel));
    }
  return index;
}

function declarationsIn(code: string): FileDeclarations {
  const found: FileDeclarations = { topLevel: new Set(), extended: new Set() };
  let braceDepth = 0;
  let scanned = 0;
  for (const { kind, name, at } of declarationsOf(code)) {
    for (; scanned < at; scanned += 1) {
      if (code[scanned] === "{") braceDepth += 1;
      if (code[scanned] === "}") braceDepth -= 1;
    }
    if (kind === "extension") found.extended.add(name);
    else if (braceDepth === 0) found.topLevel.add(name);
  }
  return found;
}

function gitExitCode(error: unknown): unknown {
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause ? cause.code : undefined;
}

const basenameOf = (rel: string) => path.posix.basename(rel).toLowerCase();

export const isAppFolder = (folder: string) => !NOT_APP_FOLDER.test(folder) && !TEST_FOLDER.test(folder);
const isAppCode = (rel: string) => rel.endsWith(".swift") && rel.split("/").slice(0, -1).every(isAppFolder);
