import path from "node:path";
import type { Keep, Selection } from "@codual/variants-core";
import type { CodeSpan, FileTokens } from "@codual/variants-fingerprint";
import { type AppFacts, type Palette, screenCode } from "./facts.js";
import type { FileChanges } from "./worktree-changes.js";

interface Drift {
  /** The kind and value, which drift is told apart by, never where it's written. */
  key: string;
  what: string;
  instead: string;
  span: CodeSpan;
}

/** A changed file's values, and which kinds of them are checked. */
interface ChangedFile {
  tokens: FileTokens;
  text: string;
  colorsAndType: boolean;
  spacing: boolean;
  radii: boolean;
}

// Hairlines and pill corners are deliberate, whatever the scale.
const isScaleExempt = (value: number) => value <= 1 || value >= 999;
// An SF Symbol and the modifiers chained on it, ending where its `.font(` starts.
const SYMBOL_CHAIN =
  /\bImage\(\s*systemName:\s*"[^"]*"\s*\)(?:\s*\.\w+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\s*$/;
const CHAIN_REACH = 600;

/** Whether the font at `index` (its `.font(` or a value in it) sizes an SF Symbol, which isn't text. */
export function sizesSymbol(text: string, index: number) {
  const font = text.lastIndexOf(".font(", index);
  return font >= 0 && SYMBOL_CHAIN.test(text.slice(Math.max(0, font - CHAIN_REACH), font));
}

function driftOf(palette: Palette, file: ChangedFile): Drift[] {
  const { tokens, text } = file;
  const colors = new Set(palette.colors.map((color) => color.slice(0, 7).toLowerCase()));
  const drift = (kind: string, what: string, instead: string, span: CodeSpan) => ({
    key: `${kind}:${what}`,
    what,
    instead,
    span,
  });
  const scale = (kind: "spacing" | "radii", name: string, scope: string) =>
    !file[kind] || palette[kind].length === 0
      ? []
      : tokens[kind].flatMap(({ value, span }) =>
          value === undefined || isScaleExempt(value) || palette[kind].includes(value)
            ? []
            : [
                drift(
                  kind,
                  `${name} ${value}`,
                  `isn't on the app's ${scope} scale; use one from tokens.${kind}`,
                  span,
                ),
              ],
        );
  const looks = file.colorsAndType
    ? [
        ...tokens.colors.flatMap(({ value, span }) => {
          const color = value?.toLowerCase();
          // An opacity of one of the app's colors is that color; a clear one shows none.
          return color === undefined ||
            (color.endsWith("00") && color.length === 9) ||
            colors.has(color.slice(0, 7))
            ? []
            : [
                drift(
                  "color",
                  color.toUpperCase(),
                  "isn't one of the app's colors; use one from tokens",
                  span,
                ),
              ];
        }),
        ...tokens.typeStyles.flatMap(({ value, span }) =>
          value?.size === undefined || palette.typeSizes.includes(value.size) || sizesSymbol(text, span.start)
            ? []
            : [
                drift(
                  "type",
                  `Text size ${value.size}`,
                  "isn't one of the app's type styles; use one from tokens.type",
                  span,
                ),
              ],
        ),
      ]
    : [];
  return [...looks, ...scale("spacing", "Spacing", "spacing"), ...scale("radii", "Corner radius", "corner")];
}

/** The values the variant's files use that the app doesn't use anywhere, one reason per value. */
export function addedDrift(palette: Palette, files: readonly ChangedFile[]): string[] {
  const added = new Map<string, Drift>();
  for (const drift of files.flatMap((file) => driftOf(palette, file))) {
    if (!added.has(drift.key)) added.set(drift.key, drift);
  }
  return [...added.values()].map(
    ({ what, instead, span }) => `${what} at ${path.basename(span.file)}:${span.line} ${instead}.`,
  );
}

/**
 * Drift in every file the variant changed. Colors and type count only with Colors & type fixed. In the screen's own
 * code, what Fixed holds is left to the Fixed check, so one value gets one reason. A file Codual can't read isn't
 * checked.
 */
export function variantDrift(
  app: AppFacts,
  variant: AppFacts,
  selection: Selection,
  changes: FileChanges,
  keep: Keep,
): string[] {
  const palette = app.palette?.(selection);
  if (palette === undefined) return [];
  const screenFiles = new Set(screenCode(app, selection));
  const files = [...changes].flatMap(([file, text]) => {
    const tokens = text === null ? undefined : variant.fileTokens?.(file);
    return text === null || tokens === undefined
      ? []
      : [{ tokens, text, ...checked(keep, screenFiles.has(file)) }];
  });
  return addedDrift(palette, files);
}

const checked = (keep: Keep, inScreen: boolean) => ({
  colorsAndType: keep.look && !inScreen,
  spacing: !(keep.layout && inScreen),
  radii: !(keep.look && inScreen),
});
