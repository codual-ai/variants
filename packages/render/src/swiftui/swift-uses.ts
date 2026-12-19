import { declarationsOf } from "./swift-declarations.js";

const PREVIEW = /#Preview\b/;
// `import struct Foundation.Date` declares nothing.
const IMPORT = /^[^\S\n]*(?:@\w+\s+)*import\b.*$/gm;
// Right before a type's keyword, on its line.
const PRIVATE_BEFORE = /\b(?:file)?private\b[^\n;]*$/;

/** One of a file's types, private to it or shared with others, or an extension; from its keyword to its last brace. */
interface TypeCode {
  name: string;
  kind: "extension" | "private" | "shared";
  text: string;
}

/**
 * The part of each file that `code` can be using, by file; all of it is code only. A type is left out when neither
 * `code` nor anything it uses names it, such as the page a screen opens from. Whatever can be used without its name
 * is kept, such as an extension of `View`.
 */
export function codeUsedBy(code: readonly string[], files: ReadonlyMap<string, string>): Map<string, string> {
  const used = new Map<string, string>();
  const typesOf = new Map<string, { file: string; text: string }[]>();
  const named = new Set<string>();
  const addNamesIn = (text: string) => {
    for (const word of wordsIn(text)) named.add(word);
  };
  const use = (file: string, text: string) => {
    used.set(file, `${used.get(file) ?? ""}${text}\n`);
    addNamesIn(text);
  };

  const read = [...files].map(([file, text]) => ({ file, ...separated(text) }));
  const declared = new Set(
    read.flatMap(({ types }) => types.flatMap(({ kind, name }) => (kind === "shared" ? [name] : []))),
  );
  for (const text of code) addNamesIn(text);
  for (const { file, types, rest } of read) {
    use(file, rest);
    for (const type of types) {
      const sameName = typesOf.get(type.name);
      if (type.kind === "extension" && !declared.has(type.name)) use(file, type.text);
      else if (sameName !== undefined) sameName.push({ file, text: type.text });
      else typesOf.set(type.name, [{ file, text: type.text }]);
    }
  }
  // Grows as it's read: using a type names more of them.
  for (const word of named) for (const { file, text } of typesOf.get(word) ?? []) use(file, text);
  return used;
}

/** Every name and number in `code`, as often as it's there. */
export const wordsIn = (code: string): string[] => code.match(/\w+/g) ?? [];

/** A file's outermost types and extensions, and its other code without its previews, which the app never uses. */
function separated(source: string): { types: TypeCode[]; rest: string } {
  const code = source.replace(IMPORT, "");
  const types: TypeCode[] = [];
  let rest = "";
  let end = 0;
  for (const block of outerBlocks(code)) {
    const before = code.slice(end, block.start);
    // A type's own block comes right after it; only a typealias has none.
    const type = declarationsOf(before).findLast(({ kind }) => kind !== "typealias");
    if (type !== undefined) {
      rest += before.slice(0, type.at);
      const access = PRIVATE_BEFORE.test(before.slice(0, type.at)) ? "private" : "shared";
      const kind = type.kind === "extension" ? "extension" : access;
      types.push({ name: type.name, kind, text: code.slice(end + type.at, block.end) });
    } else rest += PREVIEW.test(before) ? before : code.slice(end, block.end);
    end = block.end;
  }
  return { types, rest: rest + code.slice(end) };
}

/** Where each pair of braces that's in no other starts and ends. */
function outerBlocks(code: string): { start: number; end: number }[] {
  const blocks: { start: number; end: number }[] = [];
  let depth = 0;
  let start = 0;
  for (const { 0: brace, index } of code.matchAll(/[{}]/g)) {
    if (brace === "{" && depth === 0) start = index;
    depth += brace === "{" ? 1 : -1;
    if (depth === 0) blocks.push({ start, end: index + 1 });
  }
  return blocks;
}
