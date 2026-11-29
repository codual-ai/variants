const PREVIEW = /#Preview\b/g;
const PREVIEW_PROVIDER = /\bstatic\s+var\s+previews\s*:\s*some\s+View\s*\{/;
const PREVIEW_NAME = /^\(\s*"((?:[^"\\\n]|\\.)*)"/;
const HAS_PREVIEW = /#Preview\b|\bPreviewProvider\b/;
const UIKIT_VIEW = /\bUI\w*(?:View|Controller)\b/;
const PREVIEWABLE = /^\s*@Previewable\s+/;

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
  const code = codeOnly(body).split("\n");
  if (code.some((line) => UIKIT_VIEW.test(line)))
    return { unusable: "it shows a UIKit view, which Codual can't draw yet" };
  const state: string[] = [];
  const kept: string[] = [];
  for (const [index, line] of body.split("\n").entries()) {
    const lineCode = code[index] ?? "";
    if (!PREVIEWABLE.test(lineCode)) kept.push(line);
    else if (lineCode.includes(";") || !balanced(lineCode))
      return { unusable: "each @Previewable has to be one declaration on its own line" };
    else state.push(line.replace(PREVIEWABLE, "").trim());
  }
  return { state, body: kept.join("\n") };
}

const balanced = (code: string) =>
  ["()", "[]", "{}"].every(
    ([open, close]) => code.split(open ?? "").length === code.split(close ?? "").length,
  );

/**
 * How the file's previews build the view: the body of the `#Preview` named after it, else the first one, else
 * a `PreviewProvider`'s `previews`. Undefined when the file has none.
 */
export function previewBody(source: string, view: string): string | undefined {
  const code = codeOnly(source);
  const previews = [...code.matchAll(PREVIEW)].flatMap((match) => {
    let at = skipSpace(code, match.index + match[0].length);
    let name: string | undefined;
    if (code[at] === "(") {
      const close = closing(code, at);
      if (close === -1) return [];
      name = PREVIEW_NAME.exec(source.slice(at, close))?.[1];
      at = skipSpace(code, close + 1);
    }
    const body = blockAt(source, code, at);
    return body === undefined ? [] : [{ name, body }];
  });
  const preview = previews.find(({ name }) => name === view) ?? previews[0];
  if (preview !== undefined) return preview.body;
  const provider = PREVIEW_PROVIDER.exec(code);
  return provider === null ? undefined : blockAt(source, code, provider.index + provider[0].length - 1);
}

/** The text inside the braces opening at `at`, if they open and close there. */
function blockAt(source: string, code: string, at: number): string | undefined {
  if (code[at] !== "{") return undefined;
  const close = closing(code, at);
  return close === -1 ? undefined : source.slice(at + 1, close);
}

const skipSpace = (code: string, at: number) => at + (/^\s*/.exec(code.slice(at))?.[0].length ?? 0);

/** The index of the bracket closing the one at `open`, or -1. */
function closing(code: string, open: number): number {
  const pairs: Record<string, string> = { "(": ")", "{": "}" };
  const close = pairs[code[open] ?? ""];
  let depth = 0;
  for (let index = open; index < code.length; index += 1) {
    if (code[index] === code[open]) depth += 1;
    else if (code[index] === close && --depth === 0) return index;
  }
  return -1;
}

/**
 * The source with comments (Swift's nest) and string literals blanked out, every offset kept, so neither is read as
 * code. Raw strings (`#"…"#`) and multi-line strings are strings too; an interpolation's code stays code.
 */
export function codeOnly(source: string): string {
  const chars = source.split("");
  const blank = (from: number, to: number) => {
    for (let index = from; index < to; index += 1) if (chars[index] !== "\n") chars[index] = " ";
  };
  readCode(source, 0, false, blank);
  return chars.join("");
}

type Blank = (from: number, to: number) => void;
const STRING_START = /(#*)("""|")/y;

/** Reads code from `at`; in an interpolation, up to and past the `)` closing it. Returns where it stopped. */
function readCode(source: string, at: number, interpolation: boolean, blank: Blank): number {
  let depth = 0;
  let index = at;
  while (index < source.length) {
    STRING_START.lastIndex = index;
    const string = source[index] === '"' || source[index] === "#" ? STRING_START.exec(source) : null;
    if (source.startsWith("//", index)) {
      const end = source.indexOf("\n", index);
      blank(index, end === -1 ? source.length : end);
      index = end === -1 ? source.length : end;
    } else if (source.startsWith("/*", index)) {
      const end = commentEnd(source, index);
      blank(index, end);
      index = end;
    } else if (string !== null) {
      index = readString(source, index, string[1]?.length ?? 0, string[2] ?? '"', blank);
    } else {
      if (interpolation && source[index] === "(") depth += 1;
      else if (interpolation && source[index] === ")" && depth-- === 0) return index + 1;
      index += 1;
    }
  }
  return index;
}

/** Blanks the string literal at `at`, but not the code of its interpolations, and returns where it ends. */
function readString(source: string, at: number, hashes: number, quote: string, blank: Blank): number {
  const close = quote + "#".repeat(hashes);
  const escapeMark = `\\${"#".repeat(hashes)}`;
  let from = at;
  let index = at + hashes + quote.length;
  while (index < source.length) {
    if (source.startsWith(close, index)) {
      blank(from, index + close.length);
      return index + close.length;
    }
    if (quote === '"' && source[index] === "\n") break;
    if (source.startsWith(escapeMark, index)) {
      const next = index + escapeMark.length;
      if (source[next] === "(") {
        blank(from, next + 1);
        const end = readCode(source, next + 1, true, blank);
        blank(end - 1, end);
        from = end;
        index = end;
      } else index = next + 1;
    } else index += 1;
  }
  blank(from, index);
  return index;
}

function commentEnd(source: string, start: number): number {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source.startsWith("/*", index)) {
      depth += 1;
      index += 1;
    } else if (source.startsWith("*/", index)) {
      index += 1;
      if (--depth === 0) return index + 1;
    }
  }
  return source.length;
}
