import type { Ask } from "../types.js";

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * Where a key moves from the focused card: ← → along its round, ↓ to the first variant of the newest round grown
 * from it, ↑ to the variant its round grew from, Home to the original. Undefined when the key doesn't move.
 */
export function treeKeyTarget(
  key: string,
  focused: string,
  root: string,
  asks: readonly Ask[],
): string | undefined {
  if (key === "Home") return root;
  const round = asks.find((ask) => ask.variants.includes(focused));
  if (key === "ArrowUp") return round?.from;
  if (key === "ArrowDown") return asks.findLast((ask) => ask.from === focused)?.variants[0];
  const step = STEPS[key];
  if (step === undefined || round === undefined) return undefined;
  return round.variants[round.variants.indexOf(focused) + step];
}
