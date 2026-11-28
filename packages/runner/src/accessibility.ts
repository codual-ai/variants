import path from "node:path";
import { sizesSymbol } from "./drift.js";
import type { ScreenSummary } from "./facts.js";
import type { FileChanges } from "./worktree-changes.js";

interface Rule {
  /** Matches the whole control, so its label is looked for inside it; the `key` group is what it's told apart by. */
  pattern: RegExp;
  /** What, inside the match, already fixes it. */
  fixed?: RegExp;
  /** A match that isn't a problem after all, read with the file around it. */
  exempt?: (text: string, index: number, match: string) => boolean;
  /** What a match is told apart by, when its `key` group holds more, such as an icon's size. */
  keyOf?: (key: string) => string;
  what: string;
  /** What's wrong and what to do instead. */
  problem: string;
}

// Arguments, closures and JSX props, nested up to three deep, so `{() => go()}` or `{ dismiss() }` don't end a match.
const INSIDE = String.raw`(?:[^()]|\((?:[^()]|\([^()]*\))*\))*`;
const PARENS = String.raw`\(${INSIDE}\)`;
const BRACES = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
const PROPS = `(?:[^<>{}]|${BRACES})*`;
const SYMBOL = String.raw`Image\(\s*systemName:\s*(?<key>"[^"]*")\s*\)(?:\s*\.\w+${PARENS})*`;
const RN_ICON = String.raw`\w*Icon\w*|Ionicons|Feather|FontAwesome\w*|Image`;
const rule = (pattern: string, rest: Omit<Rule, "pattern">): Rule => ({
  pattern: new RegExp(pattern, "g"),
  ...rest,
});

const RULES: Readonly<Record<ScreenSummary["framework"], readonly Rule[]>> = {
  swiftui: [
    rule(
      String.raw`Button\s*(?:${PARENS}\s*|${BRACES}\s*label:\s*)?\{\s*${SYMBOL}\s*\}(?:\s*\.\w+${PARENS})*`,
      {
        fixed: /accessibilityLabel/,
        what: "An icon-only button",
        problem: "has no label for VoiceOver; add .accessibilityLabel saying what it does",
      },
    ),
    rule(String.raw`(?<key>\.font\(\.(?:system|custom)\([^()]*\bsize:[^()]*\))`, {
      fixed: /relativeTo:/,
      exempt: (text, index, match) => sizesSymbol(text, index) || isScaledMetric(text, match),
      what: "Text",
      problem: "has a fixed size that won't grow with Dynamic Type; use one of the app's type styles",
    }),
  ],
  compose: [
    rule(String.raw`IconButton\s*${PARENS}\s*\{\s*Icon\s*\(\s*(?<key>[\w.]+)${INSIDE}\)\s*\}`, {
      fixed: /contentDescription\s*=(?!\s*null\b)/,
      what: "An icon button",
      problem: "has no label for TalkBack; give its Icon a contentDescription saying what it does",
    }),
    rule(String.raw`(?<key>fontSize\s*=\s*\d+(?:\.\d+)?\.dp)`, {
      what: "Text",
      problem: "is sized in dp, so it won't grow with the user's font size; use sp",
    }),
  ],
  "react-native": [
    rule(String.raw`<(Pressable|Touchable\w+)\b${PROPS}>\s*(?<key><(?:${RN_ICON})\b${PROPS}\/>)\s*<\/\1>`, {
      fixed: /accessibilityLabel|aria-label/,
      keyOf: (icon) => icon.match(/^<\w+|\bname=(?:"[^"]*"|\{[^}]*\})/g)?.join(" ") ?? icon,
      what: "An icon-only button",
      problem: "has no label for screen readers; add accessibilityLabel saying what it does",
    }),
    rule(String.raw`<(?<key>Text|TextInput)\b(?:[^<>{}]|${BRACES})*?allowFontScaling=\{false\}`, {
      what: "Text",
      problem: "turns off font scaling; use maxFontSizeMultiplier to cap it instead",
    }),
  ],
};

/** Whether a font's size is a `@ScaledMetric` property, which grows with Dynamic Type. */
function isScaledMetric(text: string, font: string) {
  const size = /\bsize:\s*(\w+)/.exec(font)?.[1];
  return size !== undefined && new RegExp(String.raw`@ScaledMetric\b[^\n]*\bvar\s+${size}\b`).test(text);
}

/** Each rule's matches in `text`, keyed by what matters to a screen reader, with the line of each. */
function findings(rules: readonly Rule[], text: string) {
  return rules.flatMap((rule) =>
    [...text.matchAll(rule.pattern)]
      .filter(({ index, 0: match }) => !rule.fixed?.test(match) && !rule.exempt?.(text, index, match))
      .map(({ index, groups }) => ({
        rule,
        key: `${rule.problem}\0${(rule.keyOf ?? String)((groups?.key ?? "").replace(/\s+/g, " "))}`,
        line: text.slice(0, index).split("\n").length,
      })),
  );
}

/**
 * The accessibility problems a variant adds to its parent's files, one reason each; a file the parent doesn't have
 * starts empty. A problem the parent already has is compared by what's written, not where, so it never counts.
 */
export function addedAccessibility(
  framework: ScreenSummary["framework"],
  parent: ReadonlyMap<string, string>,
  changes: FileChanges,
): string[] {
  return [...changes].flatMap(([file, text]) => {
    if (text === null) return [];
    const existing = new Map<string, number>();
    for (const { key } of findings(RULES[framework], parent.get(file) ?? "")) {
      existing.set(key, (existing.get(key) ?? 0) + 1);
    }
    return findings(RULES[framework], text).flatMap(({ rule, key, line }) => {
      const left = existing.get(key) ?? 0;
      existing.set(key, left - 1);
      return left > 0 ? [] : [`${rule.what} at ${path.basename(file)}:${line} ${rule.problem}.`];
    });
  });
}
