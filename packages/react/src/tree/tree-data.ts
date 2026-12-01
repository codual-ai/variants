import type { Platform, Variant } from "@codual/variants-core/browser";
import { askText, quoted, roundLabel } from "../ask-rounds.js";
import { askedAt } from "../asked-at.js";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantDetails } from "../types.js";
import { canPreview } from "../variant-state.js";
import type { Outline } from "./outline.js";

/** What the tree and the round section share, worked out once per render of the column. */
export interface TreeData {
  readonly outline: Outline;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly platform: Platform;
  readonly byId: ReadonlyMap<string, Variant>;
  /** The titles more than one round has, which then add a variant's name to tell them apart. */
  readonly repeatedTitles: ReadonlySet<string>;
  /** Your current screen. */
  readonly root: Variant;
  /** The round holding the design on the phone; `null` while it shows your current screen. */
  readonly phoneRound: string | null;
  /** The variant on the phone, and the design it is a version of, or itself. */
  readonly previewing: string;
  readonly shownDesign: string;
  /** The variant asks grow from. */
  readonly base: string;
  readonly onPreview: (variantId: string) => void;
  /** Draws a variant's preview again; without it, failed previews offer nothing to do. */
  readonly onRetryPreview: ((variantId: string) => void) | undefined;
}

/** What a finished round says when it made none. */
export const NO_VARIANTS = "No variants";

/** What each round asked for that another round asked for too. */
export function repeatedTitles(asks: readonly ShownAsk[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const ask of asks) {
    if (ask.place === null) continue;
    const title = askText(ask);
    if (seen.has(title)) repeated.add(title);
    seen.add(title);
  }
  return repeated;
}

/** A round's variants that are still in the tree. */
export const variantsOf = (data: TreeData, ask: ShownAsk): readonly Variant[] =>
  ask.variants.flatMap((id) => {
    const variant = data.byId.get(id);
    return variant === undefined ? [] : [variant];
  });

/** The names of a round's variants that are ready. */
const readyNames = (data: TreeData, ask: ShownAsk): readonly string[] =>
  variantsOf(data, ask)
    .filter(canPreview)
    .map((variant) => nameOf(data, variant.id));

/** "1 of 3 ready" while a round is still being made; nothing once it is done. */
export const roundStatus = (data: TreeData, ask: ShownAsk) =>
  ask.seconds === null ? `${readyNames(data, ask).length} of ${ask.wanted} ready` : "";

export const nameOf = (data: TreeData, id: string) => data.details[id]?.name ?? id;

/** What tells a round's title from another's that asked the same: ": Big hand on a tray", or nothing. */
function titleSuffix(data: TreeData, ask: ShownAsk): string {
  const [first] = data.repeatedTitles.has(askText(ask)) ? readyNames(data, ask) : [];
  return first === undefined ? "" : `: ${first}`;
}

/** A round's title: what was asked, and its first ready variant's name when another round asked the same. */
export const roundTitle = (data: TreeData, ask: ShownAsk) => `${askText(ask)}${titleSuffix(data, ask)}`;

/** "from 1.1.2" on a round whose parent isn't the row it is nested under, so nothing else in the tree says it. */
function originWords({ outline }: TreeData, { place }: ShownAsk): string {
  if (place === null || place.parent === null || place.parent === place.under) return "";
  const parent = outline.rounds.get(place.parent)?.place.number;
  return parent === undefined ? "" : `from ${parent}`;
}

const timeWords = ({ startedAt }: ShownAsk) => (startedAt === undefined ? "" : askedAt(startedAt));

const joined = (...parts: readonly string[]) => parts.filter((part) => part !== "").join(" · ");

/** A row's second line: how far the round is, or that it has nothing, or where it grew from and when it was asked. */
export function rowWords(data: TreeData, ask: ShownAsk): string {
  if (ask.seconds === null) return roundStatus(data, ask);
  return joined(originWords(data, ask), readyNames(data, ask).length === 0 ? NO_VARIANTS : timeWords(ask));
}

/** A round in words, for screen readers and its tooltip: "Round 1.2 · “Calmer” · from Warm glow table · Nov 30, …". */
export function roundWords(data: TreeData, ask: ShownAsk): string {
  const title = `${quoted(askText(ask), ask.quickAsk === null)}${titleSuffix(data, ask)}`;
  const origin = originWords(data, ask);
  const name = nameOf(data, ask.from);
  const from = origin === "" ? `from ${name}` : `${origin} · ${name}`;
  return joined(roundLabel(ask), title, from, timeWords(ask), roundStatus(data, ask));
}
