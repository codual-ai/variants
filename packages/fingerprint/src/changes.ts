/** Whether one aspect changed, and why when it did. */
export type Comparison =
  | { readonly changed: false }
  | { readonly changed: true; readonly reasons: readonly [string, ...string[]] };

export function comparisonOf(reasons: readonly string[]): Comparison {
  const [first, ...rest] = reasons;
  return first === undefined ? { changed: false } : { changed: true, reasons: [first, ...rest] };
}

/** What one multiset has that the other lacks, each in order of first appearance, repeats counted. */
export function multisetDifference(
  base: readonly string[],
  variant: readonly string[],
): { removed: string[]; added: string[] } {
  const counts = new Map<string, number>();
  for (const item of variant) counts.set(item, (counts.get(item) ?? 0) + 1);
  const removed: string[] = [];
  for (const item of base) {
    const left = counts.get(item) ?? 0;
    if (left > 0) counts.set(item, left - 1);
    else removed.push(item);
  }
  const added: string[] = [];
  for (const item of variant) {
    const left = counts.get(item) ?? 0;
    if (left === 0) continue;
    counts.set(item, left - 1);
    added.push(item);
  }
  return { removed, added };
}

/** What one set has that the other lacks, each in the order given. */
export function setDifference(
  base: readonly string[],
  variant: readonly string[],
): { removed: string[]; added: string[] } {
  const baseItems = new Set(base);
  const variantItems = new Set(variant);
  return {
    removed: [...baseItems].filter((item) => !variantItems.has(item)),
    added: [...variantItems].filter((item) => !baseItems.has(item)),
  };
}

/**
 * Reads what went and what came as swaps, paired in order, so one replacement reads as `old → new`; anything
 * left over reads as removed or added. The pairing only shapes the wording, never whether something changed.
 */
export function swapReasons<T>(
  subject: string,
  removed: readonly T[],
  added: readonly T[],
  describe: (item: T) => string,
  note: (to: T, from?: T) => string = () => "",
): string[] {
  const reasons: string[] = [];
  const lead = subject === "" ? "" : `${subject} `;
  const swaps = Math.min(removed.length, added.length);
  for (const [index, to] of added.entries()) {
    const from = index < swaps ? removed[index] : undefined;
    const change = from === undefined ? `added ${describe(to)}` : `${describe(from)} → ${describe(to)}`;
    reasons.push(`${lead}${change}${note(to, from)}`);
  }
  for (const from of removed.slice(swaps)) reasons.push(`${lead}removed ${describe(from)}`);
  return reasons;
}

export const sameList = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((item, index) => item === second[index]);
