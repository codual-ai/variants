import { sameList, swapReasons } from "./changes.js";
import { type LayoutNode, TOKEN_GROUPS, type TokenGroup } from "./facts.js";
import { type LookUse, type LookUses, UNRESOLVED } from "./look-values.js";
import { keysByElement } from "./placement.js";

export const GROUP_NAMES: Readonly<Record<TokenGroup, string>> = {
  colors: "colors",
  typeStyles: "type styles",
  fonts: "fonts",
  spacing: "spacing",
  radii: "corner radii",
};

const WRITTEN_IN_PLACE = " (written in place)";
const OFF_SYSTEM = " (written in place, off the design system)";

/**
 * Why the look changed: for each group of tokens, the distinct values used. A token is told apart by its key
 * (and theme), a value written in place by the value itself, so swapping a token for a raw value is a change
 * even when the two are equal. Where a value appears, and how often, is left to `lookPlacementReasons`.
 */
export function lookReasons(base: LookUses, variant: LookUses): string[] {
  return TOKEN_GROUPS.flatMap((group) => groupReasons(GROUP_NAMES[group], base[group], variant[group]));
}

/**
 * For screens with the same layout: the groups whose values moved between elements. Within one element the order
 * doesn't count, so reordering an element's modifiers changes nothing.
 */
export function lookPlacementReasons(
  base: { layout: LayoutNode; tokens: LookUses },
  variant: { layout: LayoutNode; tokens: LookUses },
): string[] {
  const moved = (group: TokenGroup) =>
    !sameList(
      keysByElement(base.layout, base.tokens[group], lookKey),
      keysByElement(variant.layout, variant.tokens[group], lookKey),
    );
  return TOKEN_GROUPS.filter(moved).map((group) => `${GROUP_NAMES[group]}: used in new places`);
}

function groupReasons(subject: string, base: readonly LookUse[], variant: readonly LookUse[]): string[] {
  const baseUses = distinctUses(base);
  const variantUses = distinctUses(variant);
  const reasons = themeEditReasons(subject, base, variant);
  const removed = [...baseUses].filter(([identity]) => !variantUses.has(identity)).map(([, use]) => use);
  const added = [...variantUses].filter(([identity]) => !baseUses.has(identity)).map(([, use]) => use);
  const sameValue = replacedBySameValue(base, removed, added);
  for (const { raw, token } of sameValue) {
    reasons.push(
      `${subject}: ${valueLabel(raw)} written in place of ${describe(token)} (off the design system)`,
    );
  }
  const replacements = new Set(sameValue.map(({ raw }) => raw));
  const replaced = new Set(sameValue.map(({ token }) => token));
  return reasons.concat(
    swapReasons(
      subject,
      removed.filter((use) => !replaced.has(use)),
      added.filter((use) => !replacements.has(use)),
      describe,
      inPlaceNote,
    ),
  );
}

/**
 * Raw values the variant writes where the base reached the same value through a token. The token is taken out
 * of `removed` when the variant dropped it, so it isn't also read as a separate swap.
 */
function replacedBySameValue(
  base: readonly LookUse[],
  removed: readonly LookUse[],
  added: readonly LookUse[],
): { raw: LookUse; token: LookUse }[] {
  const removedByValue = new Map<string, LookUse[]>();
  for (const use of removed) {
    if (use.token !== undefined && use.value !== undefined) pushTo(removedByValue, use.value.key, use);
  }
  const keptByValue = new Map<string, LookUse>();
  for (const use of base) {
    if (use.token !== undefined && use.value !== undefined && !keptByValue.has(use.value.key)) {
      keptByValue.set(use.value.key, use);
    }
  }
  const pairs: { raw: LookUse; token: LookUse }[] = [];
  for (const raw of added) {
    if (raw.token !== undefined || raw.value === undefined) continue;
    const token = removedByValue.get(raw.value.key)?.shift() ?? keptByValue.get(raw.value.key);
    if (token !== undefined) pairs.push({ raw, token });
  }
  return pairs;
}

/** Tokens used on both sides that resolve to other values, as after a theme edit. */
function themeEditReasons(subject: string, base: readonly LookUse[], variant: readonly LookUse[]): string[] {
  const variantValues = valuesByIdentity(variant);
  const reasons: string[] = [];
  for (const [identity, { use, values }] of valuesByIdentity(base)) {
    const after = variantValues.get(identity)?.values;
    if (use.token === undefined || after === undefined || sameList([...values.keys()], [...after.keys()]))
      continue;
    const [was, now] = [[...values.values()].join(", "), [...after.values()].join(", ")];
    reasons.push(`${subject}: ${describe(use)} ${was} → ${now} (theme edited)`);
  }
  return reasons;
}

/** Each identity's first use and its distinct values (key to label), sorted by key so use order doesn't matter. */
function valuesByIdentity(
  uses: readonly LookUse[],
): ReadonlyMap<string, { use: LookUse; values: ReadonlyMap<string, string> }> {
  const byIdentity = new Map<string, { use: LookUse; values: Map<string, string> }>();
  for (const use of uses) {
    const identity = identityOf(use);
    const entry = byIdentity.get(identity) ?? { use, values: new Map<string, string>() };
    entry.values.set(valueKey(use), valueLabel(use));
    byIdentity.set(identity, entry);
  }
  const sorted = (values: ReadonlyMap<string, string>) =>
    new Map([...values].sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0)));
  return new Map(
    [...byIdentity].map(([identity, { use, values }]) => [identity, { use, values: sorted(values) }]),
  );
}

function distinctUses(uses: readonly LookUse[]): ReadonlyMap<string, LookUse> {
  const distinct = new Map<string, LookUse>();
  for (const use of uses) {
    const identity = identityOf(use);
    if (!distinct.has(identity)) distinct.set(identity, use);
  }
  return distinct;
}

/** A use's identity and the value it resolves to, which must both match for two uses to look the same. */
export const lookKey = (use: LookUse): string => `${identityOf(use)}${valueKey(use)}`;

/** `=` and the value's key, or `?` for an unresolved token, so no value reads as unresolved. */
const valueKey = (use: LookUse): string => (use.value === undefined ? "?" : `=${use.value.key}`);

const valueLabel = (use: LookUse): string => use.value?.label ?? UNRESOLVED;

const identityOf = (use: LookUse): string =>
  use.token === undefined ? `raw${valueKey(use)}` : `token:${use.token.key}@${use.token.theme ?? ""}`;

const describe = (use: LookUse): string => {
  if (use.token === undefined) return valueLabel(use);
  return use.token.theme === undefined ? use.token.key : `${use.token.key} (${use.token.theme})`;
};

const inPlaceNote = (to: LookUse, from?: LookUse): string => {
  if (to.token !== undefined) return "";
  return from?.token === undefined ? WRITTEN_IN_PLACE : OFF_SYSTEM;
};

function pushTo<T>(map: Map<string, T[]>, key: string, item: T) {
  const items = map.get(key);
  if (items === undefined) map.set(key, [item]);
  else items.push(item);
}
