export interface KotlinImport {
  /** The imported path without `.*`, such as `com.example.ui.Theme`. */
  path: string;
  /** The name the file uses for it: the last part of the path, or its `as` name. */
  local: string;
  star: boolean;
}

export interface KotlinFile {
  /** The file's package, or "" for the default package. */
  packageName: string;
  imports: KotlinImport[];
  /** The source with comments and string contents blanked out, so neither is read as code. */
  code: string;
}

const PACKAGE = /^[^\S\n]*package\s+([\w.`]+)/m;
const IMPORT = /^[^\S\n]*import\s+([\w.`]+?)(\.\*)?(?:\s+as\s+([\w`]+))?[^\S\n]*;?[^\S\n]*$/gm;

/** Reads the package, imports and code of a Kotlin file. */
export function readKotlin(source: string): KotlinFile {
  const code = codeOnly(source);
  const packageName = unquote(PACKAGE.exec(code)?.[1] ?? "");
  const imports = [...code.matchAll(IMPORT)].map(([, path = "", star, alias]) => {
    const unquoted = unquote(path);
    return {
      path: unquoted,
      local: alias === undefined ? (unquoted.split(".").at(-1) ?? unquoted) : unquote(alias),
      star: star !== undefined,
    };
  });
  return { packageName, imports, code };
}

const unquote = (name: string) => name.replaceAll("`", "");

/**
 * Blanks out comments (Kotlin's nest) and the text of strings and characters, keeping line breaks and the
 * code inside string templates, so a `// import x` or a "R.string.title" label is never read as code but
 * `"${stringResource(R.string.title)}"` still is.
 */
export function codeOnly(source: string): string {
  let out = "";
  let index = 0;
  const blank = (stop: number) => {
    out += source.slice(index, stop).replace(/[^\n]/g, " ");
    index = stop;
  };
  const copy = (count: number) => {
    out += source.slice(index, index + count);
    index += count;
  };
  /** Code up to the end, or inside a template up to its closing brace. */
  const code = (inTemplate: boolean) => {
    let depth = 0;
    while (index < source.length) {
      const char = source[index];
      if (inTemplate && char === "}" && depth === 0) return;
      if (source.startsWith("//", index)) {
        const end = source.indexOf("\n", index);
        blank(end === -1 ? source.length : end);
      } else if (source.startsWith("/*", index)) blank(blockCommentEnd(source, index));
      else if (source.startsWith('"""', index)) text('"""');
      else if (char === '"') text('"');
      else if (char === "'") {
        copy(1);
        blank(quotedEnd(source, index, "'"));
        copy(1);
      } else {
        if (char === "{") depth += 1;
        if (char === "}") depth -= 1;
        copy(1);
      }
    }
  };
  /** A string: its text blanked, its `${…}` templates kept as code. */
  const text = (quote: string) => {
    copy(quote.length);
    while (index < source.length && !source.startsWith(quote, index)) {
      if (quote === '"' && source[index] === "\n") return;
      if (source.startsWith("${", index)) {
        copy(2);
        code(true);
        copy(1);
      } else blank(index + (quote === '"' && source[index] === "\\" ? 2 : 1));
    }
    copy(quote.length);
  };
  code(false);
  return out;
}

function blockCommentEnd(source: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < source.length) {
    if (source.startsWith("/*", index)) {
      depth += 1;
      index += 2;
    } else if (source.startsWith("*/", index)) {
      depth -= 1;
      index += 2;
      if (depth === 0) return index;
    } else {
      index += 1;
    }
  }
  return source.length;
}

/** Where the closing quote is, skipping escapes; a line break ends an unterminated string. */
function quotedEnd(source: string, start: number, quote: string): number {
  let index = start;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") index += 2;
    else if (char === quote || char === "\n") return index;
    else index += 1;
  }
  return source.length;
}
