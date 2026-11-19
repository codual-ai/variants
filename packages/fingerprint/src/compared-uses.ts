import type { CodeSpan, FileTokens, TokenGroup, TokenRef, TypeValue } from "./facts.js";

/** Shown for a token Designlane couldn't resolve to a value. */
export const UNRESOLVED = "unresolved";

/** A value as the comparisons read it: `key` is equal exactly when two values are; `label` is for people. */
export interface ComparedValue {
  key: string;
  label: string;
}

/** A use as the comparisons read it; `value` is absent when Designlane couldn't resolve the token. */
export interface ComparedUse {
  token?: TokenRef | undefined;
  value?: ComparedValue | undefined;
  span: CodeSpan;
}

export type ComparedUses = Readonly<Record<TokenGroup, readonly ComparedUse[]>>;

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SHORT_HEX_LENGTH = 5;
const OPAQUE = "ff";
const LONG_HEX_LENGTH = 9;

/** Each group's uses with values read one way: hex colors normalized, type styles keyed by their fields. */
export function comparedUsesOf(tokens: FileTokens): ComparedUses {
  const read = <Value>(
    uses: readonly { token?: TokenRef | undefined; value?: Value | undefined; span: CodeSpan }[],
    readValue: (value: Value) => ComparedValue,
  ) =>
    uses.map((use) => ({
      token: use.token,
      value: use.value === undefined ? undefined : readValue(use.value),
      span: use.span,
    }));
  const asText = (text: string): ComparedValue => ({ key: text, label: text });
  return {
    colors: read(tokens.colors, (color) => asText(normalColor(color))),
    typeStyles: read(tokens.typeStyles, typeValue),
    fonts: read(tokens.fonts, asText),
    spacing: read(tokens.spacing, (size) => asText(String(size))),
    radii: read(tokens.radii, (size) => asText(String(size))),
  };
}

function normalColor(value: string): string {
  if (!HEX_COLOR.test(value)) return value;
  const digits = value.toLowerCase().slice(1);
  const long = value.length <= SHORT_HEX_LENGTH ? [...digits].map((digit) => digit + digit).join("") : digits;
  const color = `#${long}`;
  return color.length === LONG_HEX_LENGTH && color.endsWith(OPAQUE) ? color.slice(0, -OPAQUE.length) : color;
}

/** Keyed by its fields in a fixed order, so equal styles match; labeled `Inter, 17 pt, weight 600`. */
function typeValue(style: TypeValue): ComparedValue {
  return {
    key: JSON.stringify([style.family ?? null, style.size ?? null, style.weight ?? null]),
    label: typeLabel(style),
  };
}

function typeLabel({ family, size, weight }: TypeValue): string {
  const parts = [
    family,
    size === undefined ? undefined : `${size} pt`,
    weight === undefined ? undefined : `weight ${weight}`,
  ];
  const text = parts.filter((part) => part !== undefined).join(", ");
  return text === "" ? "no family, size or weight" : text;
}
