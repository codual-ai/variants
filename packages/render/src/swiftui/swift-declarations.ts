const KINDS = "class|struct|enum|actor|protocol|typealias|extension";
// The same declaration, in git grep's POSIX syntax. POSIX has no `\b`, and newer git (2.54, on macOS 27) matches
// nothing with it, so the start of a word is the line's start or a character that can't be in a name.
export const DECLARATION_GREP = `(^|[^A-Za-z0-9_])(${KINDS})[[:space:]]+[A-Za-z_][A-Za-z0-9_]*`;
const DECLARATION = new RegExp(`\\b(${KINDS})\\s+([A-Za-z_][A-Za-z0-9_]*)`, "g");
// `class func`, `class var`: a modifier, not a declaration.
const NOT_A_NAME: ReadonlySet<string> = new Set(["func", "var", "let", "case", "subscript", "init"]);

/** Each type `code` declares or extends, and where its declaration starts; `code` without comments or strings. */
export function declarationsOf(code: string): { kind: string; name: string; at: number }[] {
  return [...code.matchAll(DECLARATION)].flatMap((match) => {
    const [, kind, name] = match;
    return kind === undefined || name === undefined || NOT_A_NAME.has(name)
      ? []
      : [{ kind, name, at: match.index }];
  });
}

// At the start of a line, so not a member or a local.
const TOP_LEVEL_VALUE = /^(?:(?:@\w+|public|package|internal|nonisolated)\s+)*(?:func|let|var)\s+(\w+)/gm;

/** The names `code` declares or extends that other files may use: its types, and its top-level functions and values. */
export const namesIn = (code: string): string[] => [
  ...declarationsOf(code).map(({ name }) => name),
  ...[...code.matchAll(TOP_LEVEL_VALUE)].flatMap(([, name]) => name ?? []),
];
