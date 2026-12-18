/** The name of the preview in sample data Codual added to a file, which is used over the file's own. */
export const SAMPLE_PREVIEW = "Codual sample data";

const PREVIEW = /#Preview\b/g;
// Its conformance may follow other ones, but not the opening brace.
const PREVIEW_PROVIDER = /\bstruct\s+([A-Za-z_][A-Za-z0-9_]*)\s*:[^{]*\bPreviewProvider\b/;
// The preview's name is its first argument, when that is a plain string literal.
const PREVIEW_NAME = /^\(\s*"((?:[^"\\\n]|\\.)*)"/;
const HAS_PREVIEW = /#Preview\b|\bPreviewProvider\b/;
const UIKIT_VIEW = /\bUI\w*(?:View|Controller)\b/;
const PREVIEWABLE = /^\s*@Previewable\s+/;
const WHITESPACE = /\s/;
const CLOSING_BRACKET: Readonly<Record<string, string>> = { "(": ")", "{": "}" };

/** A preview Codual builds its host from: state it lifts into the host, and the body. Or why it can't use it. */
export type Preview = { state: string[]; body: string } | { unusable: string };

/**
 * The file's preview of the view, as `previewBody` finds it, with each `@Previewable` line lifted out as host
 * state; why it can't be used, for one Codual can't build; undefined for a file with no preview.
 */
export function previewOf(source: string, view: string): Preview | undefined {
  const body = previewBody(source, view);
  if (body === undefined)
    return HAS_PREVIEW.test(codeOnly(source)) ? { unusable: "its braces don't close" } : undefined;
  const code = codeOnly(body);
  if (UIKIT_VIEW.test(code)) return { unusable: "it shows a UIKit view, which Codual can't draw yet" };
  // `codeOnly` keeps every newline, so its lines pair with the body's.
  const codeLines = code.split("\n");
  const state: string[] = [];
  const kept: string[] = [];
  for (const [index, line] of body.split("\n").entries()) {
    const lineCode = codeLines[index] ?? "";
    if (!PREVIEWABLE.test(lineCode)) kept.push(line);
    else if (lineCode.includes(";") || !isBalanced(lineCode))
      return { unusable: "each @Previewable has to be one declaration on its own line" };
    else state.push(line.replace(PREVIEWABLE, "").trim());
  }
  return { state, body: kept.join("\n") };
}

/** Whether the file has a preview of the view that Codual can draw it with. */
export function hasUsablePreview(source: string, view: string): boolean {
  const preview = previewOf(source, view);
  return preview !== undefined && !("unusable" in preview);
}

const countOf = (code: string, char: string) => code.split(char).length - 1;

const isBalanced = (code: string) =>
  ["()", "[]", "{}"].every((pair) => countOf(code, pair.charAt(0)) === countOf(code, pair.charAt(1)));

/**
 * How the file's previews build the view: the body of sample data's `#Preview`, else of the one named after the view,
 * else of the first one, else a `PreviewProvider`'s `previews`, read through the provider so its other members resolve.
 * Undefined when the file has none.
 */
export function previewBody(source: string, view: string): string | undefined {
  const code = codeOnly(source);
  const previews = [...code.matchAll(PREVIEW)].flatMap((match) => {
    const preview = previewAfter(source, code, match.index + match[0].length);
    return preview === undefined ? [] : [preview];
  });
  const named = (wanted: string) => previews.find(({ name }) => name === wanted);
  const preview = named(SAMPLE_PREVIEW) ?? named(view) ?? previews[0];
  if (preview !== undefined) return preview.body;
  const provider = PREVIEW_PROVIDER.exec(code);
  return provider?.[1] === undefined ? undefined : ` ${provider[1]}.previews `;
}

type FoundPreview = { name: string | undefined; body: string };

/** The name and body of the `#Preview` whose arguments, if any, start at `at`. */
function previewAfter(source: string, code: string, at: number): FoundPreview | undefined {
  let bodyStart = skipSpace(code, at);
  let name: string | undefined;
  if (code[bodyStart] === "(") {
    const argumentsEnd = closingBracket(code, bodyStart);
    if (argumentsEnd === undefined) return undefined;
    name = PREVIEW_NAME.exec(source.slice(bodyStart, argumentsEnd))?.[1];
    bodyStart = skipSpace(code, argumentsEnd + 1);
  }
  const body = blockAt(source, code, bodyStart);
  return body === undefined ? undefined : { name, body };
}

/** The text inside the braces opening at `at`, if they open and close there. */
function blockAt(source: string, code: string, at: number): string | undefined {
  if (code[at] !== "{") return undefined;
  const close = closingBracket(code, at);
  return close === undefined ? undefined : source.slice(at + 1, close);
}

function skipSpace(code: string, at: number): number {
  let index = at;
  while (index < code.length && WHITESPACE.test(code.charAt(index))) index += 1;
  return index;
}

/** The index of the bracket closing the `(` or `{` at `open`, if it closes. */
function closingBracket(code: string, open: number): number | undefined {
  const opener = code.charAt(open);
  const closer = CLOSING_BRACKET[opener];
  let depth = 0;
  for (let index = open; index < code.length; index += 1) {
    if (code[index] === opener) depth += 1;
    else if (code[index] === closer) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return undefined;
}

type Blank = (from: number, to: number) => void;

/**
 * The source with comments (Swift's nest) and string literals blanked out, every offset kept, so neither is read as
 * code. Raw strings (`#"…"#`) and multi-line strings are strings too; an interpolation's code stays code.
 */
export function codeOnly(source: string): string {
  const chars = source.split("");
  const blank: Blank = (from, to) => {
    for (let index = from; index < to; index += 1) if (chars[index] !== "\n") chars[index] = " ";
  };
  // A stray `)` ends a read, as it would an interpolation; reading resumes after it.
  for (let at = 0; at < source.length; ) at = codeEnd(source, at, blank);
  return chars.join("");
}

/** Blanks the comments and strings in the code from `at`, up to and past an unopened `)`; returns where it ends. */
function codeEnd(source: string, at: number, blank: Blank): number {
  let openParens = 0;
  let index = at;
  while (index < source.length) {
    const commentEnd = lineCommentEnd(source, index) ?? blockCommentEnd(source, index);
    if (commentEnd !== undefined) {
      blank(index, commentEnd);
      index = commentEnd;
      continue;
    }
    const opening = stringOpening(source, index);
    if (opening !== undefined) {
      index = stringEnd(source, index, opening, blank);
      continue;
    }
    if (source[index] === ")") {
      if (openParens === 0) return index + 1;
      openParens -= 1;
    }
    if (source[index] === "(") openParens += 1;
    index += 1;
  }
  return index;
}

function lineCommentEnd(source: string, at: number): number | undefined {
  if (!source.startsWith("//", at)) return undefined;
  const end = source.indexOf("\n", at);
  return end === -1 ? source.length : end;
}

function blockCommentEnd(source: string, at: number): number | undefined {
  if (!source.startsWith("/*", at)) return undefined;
  let openComments = 0;
  let index = at;
  while (index < source.length) {
    if (source.startsWith("/*", index)) {
      openComments += 1;
      index += 2;
    } else if (source.startsWith("*/", index)) {
      openComments -= 1;
      index += 2;
      if (openComments === 0) return index;
    } else index += 1;
  }
  return source.length;
}

/** The `#`s opening a raw string, which its closing quote and its escapes repeat, and its quote. */
type StringOpening = { hashes: string; quote: '"' | '"""' };

function stringOpening(source: string, at: number): StringOpening | undefined {
  let quoteAt = at;
  while (source[quoteAt] === "#") quoteAt += 1;
  if (source[quoteAt] !== '"') return undefined;
  return { hashes: source.slice(at, quoteAt), quote: source.startsWith('"""', quoteAt) ? '"""' : '"' };
}

/** Blanks the string literal at `at`, but not the code of its interpolations, and returns where it ends. */
function stringEnd(source: string, at: number, { hashes, quote }: StringOpening, blank: Blank): number {
  const close = quote + hashes;
  const escapeMark = `\\${hashes}`;
  let textStart = at;
  let index = at + hashes.length + quote.length;
  while (index < source.length && !source.startsWith(close, index)) {
    if (quote === '"' && source[index] === "\n") break;
    if (!source.startsWith(escapeMark, index)) index += 1;
    else if (source[index + escapeMark.length] !== "(") index += escapeMark.length + 1;
    else {
      const interpolation = index + escapeMark.length + 1;
      blank(textStart, interpolation);
      index = codeEnd(source, interpolation, blank);
      // The interpolation's `)` is blanked with the text after it, as its `(` was.
      textStart = index - 1;
    }
  }
  const end = source.startsWith(close, index) ? index + close.length : index;
  blank(textStart, end);
  return end;
}
