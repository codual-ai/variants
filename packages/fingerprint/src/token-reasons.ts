import { sameList, swapReasons } from "./changes.js";
import { type ComparedUse, type ComparedUses, UNRESOLVED } from "./compared-uses.js";
import { type LayoutNode, TOKEN_GROUPS, type TokenGroup } from "./facts.js";
import { keysByElement } from "./placement.js";

/** Spacing is how far apart things sit, so it belongs to layout; every other group is part of the look. */
export const ASPECT_OF: Readonly<Record<TokenGroup, "layout" | "look">> = {
  colors: "look",
  typeStyles: "look",
  fonts: "look",
  spacing: "layout",
  radii: "look",
};

export const groupsOf = (aspect: "layout" | "look"): readonly TokenGroup[] =>
  TOKEN_GROUPS.filter((group) => ASPECT_OF[group] === aspect);

export const GROUP_NAMES: Readonly<Record<TokenGroup, string>> = {
  colors: "colors",
  typeStyles: "type styles",
  fonts: "fonts",
  spacing: "spacing",
  radii: "corner radii",
};

const WRITTEN_IN_PLACE = " (written in place)";
const OFF_SYSTEM = " (written in place, off the design system)";

/** How a group's reasons start: `colors:` for the look's groups, which read on their own; `layout: spacing`. */
const subjectOf = (group: TokenGroup): string =>
  ASPECT_OF[group] === "look" ? `${GROUP_NAMES[group]}:` : `${ASPECT_OF[group]}: ${GROUP_NAMES[group]}`;

/**
 * Why `groups` changed: for each group of tokens, the distinct values used. A token is told apart by its key
 * (and theme), a value written in place by the value itself, so swapping a token for a raw value is a change
 * even when the two are equal. Where a value appears, and how often, is left to `tokenPlacementReasons`.
 */
export function tokenReasons(
  base: ComparedUses,
  variant: ComparedUses,
  groups: readonly TokenGroup[],
): string[] {
  return groups.flatMap((group) => groupReasons(subjectOf(group), base[group], variant[group]));
}

/**
 * For screens with the same layout: the groups whose values moved between elements. Within one element the order
 * doesn't count, so reordering an element's modifiers changes nothing.
 */
export function tokenPlacementReasons(
  base: { layout: LayoutNode; tokens: ComparedUses },
  variant: { layout: LayoutNode; tokens: ComparedUses },
  groups: readonly TokenGroup[],
): string[] {
  const moved = (group: TokenGroup) =>
    !sameList(
      keysByElement(base.layout, base.tokens[group], useKey),
      keysByElement(variant.layout, variant.tokens[group], useKey),
    );
  return groups.filter(moved).map((group) => `${subjectOf(group)} used in new places`);
}

function groupReasons(
  subject: string,
  base: readonly ComparedUse[],
  variant: readonly ComparedUse[],
): string[] {
  const baseUses = distinctUses(base);
  const variantUses = distinctUses(variant);
  const reasons = themeEditReasons(subject, base, variant);
  const removed = [...baseUses].filter(([identity]) => !variantUses.has(identity)).map(([, use]) => use);
  const added = [...variantUses].filter(([identity]) => !baseUses.has(identity)).map(([, use]) => use);
  const sameValue = replacedBySameValue(base, removed, added);
  for (const { raw, token } of sameValue) {
    reasons.push(
      `${subject} ${valueLabel(raw)} written in place of ${describe(token)} (off the design system)`,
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
  base: readonly ComparedUse[],
  removed: readonly ComparedUse[],
  added: readonly ComparedUse[],
): { raw: ComparedUse; token: ComparedUse }[] {
  const removedByValue = new Map<string, ComparedUse[]>();
  for (const use of removed) {
    if (use.token !== undefined && use.value !== undefined) pushTo(removedByValue, use.value.key, use);
  }
  const keptByValue = new Map<string, ComparedUse>();
  for (const use of base) {
    if (use.token !== undefined && use.value !== undefined && !keptByValue.has(use.value.key)) {
      keptByValue.set(use.value.key, use);
    }
  }
  const pairs: { raw: ComparedUse; token: ComparedUse }[] = [];
  for (const raw of added) {
    if (raw.token !== undefined || raw.value === undefined) continue;
    const token = removedByValue.get(raw.value.key)?.shift() ?? keptByValue.get(raw.value.key);
    if (token !== undefined) pairs.push({ raw, token });
  }
  return pairs;
}

/** Tokens used on both sides that resolve to other values, as after a theme edit. */
function themeEditReasons(
  subject: string,
  base: readonly ComparedUse[],
  variant: readonly ComparedUse[],
): string[] {
  const variantValues = valuesByIdentity(variant);
  const reasons: string[] = [];
  for (const [identity, { use, values }] of valuesByIdentity(base)) {
    const after = variantValues.get(identity)?.values;
    if (use.token === undefined || after === undefined || sameList([...values.keys()], [...after.keys()]))
      continue;
    const [was, now] = [[...values.values()].join(", "), [...after.values()].join(", ")];
    reasons.push(`${subject} ${describe(use)} ${was} → ${now} (theme edited)`);
  }
  return reasons;
}

/** Each identity's first use and its distinct values (key to label), sorted by key so use order doesn't matter. */
function valuesByIdentity(
  uses: readonly ComparedUse[],
): ReadonlyMap<string, { use: ComparedUse; values: ReadonlyMap<string, string> }> {
  const byIdentity = new Map<string, { use: ComparedUse; values: Map<string, string> }>();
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

function distinctUses(uses: readonly ComparedUse[]): ReadonlyMap<string, ComparedUse> {
  const distinct = new Map<string, ComparedUse>();
  for (const use of uses) {
    const identity = identityOf(use);
    if (!distinct.has(identity)) distinct.set(identity, use);
  }
  return distinct;
}

/** A use's identity and the value it resolves to, which must both match for two uses to look the same. */
export const useKey = (use: ComparedUse): string => `${identityOf(use)}${valueKey(use)}`;

/** `=` and the value's key, or `?` for an unresolved token, so no value reads as unresolved. */
const valueKey = (use: ComparedUse): string => (use.value === undefined ? "?" : `=${use.value.key}`);

const valueLabel = (use: ComparedUse): string => use.value?.label ?? UNRESOLVED;

const identityOf = (use: ComparedUse): string =>
  use.token === undefined ? `raw${valueKey(use)}` : `token:${use.token.key}@${use.token.theme ?? ""}`;

const describe = (use: ComparedUse): string => {
  if (use.token === undefined) return valueLabel(use);
  return use.token.theme === undefined ? use.token.key : `${use.token.key} (${use.token.theme})`;
};

const inPlaceNote = (to: ComparedUse, from?: ComparedUse): string => {
  if (to.token !== undefined) return "";
  return from?.token === undefined ? WRITTEN_IN_PLACE : OFF_SYSTEM;
};

function pushTo<T>(map: Map<string, T[]>, key: string, item: T) {
  const items = map.get(key);
  if (items === undefined) map.set(key, [item]);
  else items.push(item);
}
