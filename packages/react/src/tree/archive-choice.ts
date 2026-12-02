import type { ShownAsk } from "../shown-asks.js";
import { inTreeOrder, isKept, type Outline } from "./outline.js";

/** How a round's box shows: "mixed" when it's checked and something under it isn't. */
export type Check = "true" | "false" | "mixed";

const keptUnder = (outline: Outline, round: string) =>
  inTreeOrder(outline, round).filter((each) => isKept(outline, each));

/** The rounds that can be archived, as their rows come. */
export const choosable = (outline: Outline, notArchivable: Readonly<Record<string, string>>) =>
  inTreeOrder(outline).filter((round) => isKept(outline, round) && notArchivable[round] === undefined);

export function checkOf(outline: Outline, checked: ReadonlySet<string>, round: string): Check {
  if (!checked.has(round)) return "false";
  return keptUnder(outline, round).every((each) => checked.has(each)) ? "true" : "mixed";
}

/** The checked rounds once a round's box is pressed: it and every kept round under it, or none of them when all were. */
export function pressed(outline: Outline, checked: ReadonlySet<string>, round: string): ReadonlySet<string> {
  const rounds = [round, ...keptUnder(outline, round)];
  const others = [...checked].filter((each) => !rounds.includes(each));
  return new Set(checkOf(outline, checked, round) === "true" ? others : [...others, ...rounds]);
}

/** What Restore brings back: the round, and every round archived under it with no kept one between. */
export function restoredWith(archived: readonly ShownAsk[], round: string): readonly string[] {
  const byId = new Map(archived.map((ask) => [ask.id, ask]));
  const isWith = (ask: ShownAsk | undefined): boolean =>
    ask !== undefined && (ask.id === round || isWith(byId.get(ask.place.under ?? "")));
  return archived.filter(isWith).map(({ id }) => id);
}
