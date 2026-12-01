import type { Platform, Variant } from "@codual/variants-core/browser";
import { askText, quoted, roundLabel } from "../ask-rounds.js";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantDetails } from "../types.js";
import { canPreview } from "../variant-state.js";
import type { Outline } from "./outline.js";
import type { Versions } from "./versions.js";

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
  readonly versions: Versions;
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
export const readyNames = (data: TreeData, ask: ShownAsk): readonly string[] =>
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

/**
 * Where a round grew from: "from Muted gaps", or "from 1.1.1 · Muted gaps" when the round that made it isn't the one
 * its row is nested under. Nothing for a round grown from your current screen.
 */
export function originWords(data: TreeData, ask: ShownAsk): string | null {
  if (ask.place === null || ask.place.parent === null) return null;
  const { parent, under } = ask.place;
  const name = nameOf(data, ask.from);
  const number = data.outline.rounds.get(parent)?.place.number;
  return parent === under || number === undefined ? `from ${name}` : `from ${number} · ${name}`;
}

/** A round in words, for screen readers and its tooltip: "Round 1.2 · “Calmer” · from Warm glow table". */
export function roundWords(data: TreeData, ask: ShownAsk): string {
  const title = `${quoted(askText(ask), ask.quickAsk === null)}${titleSuffix(data, ask)}`;
  const origin = originWords(data, ask) ?? `from ${nameOf(data, ask.from)}`;
  return [roundLabel(ask), title, origin, roundStatus(data, ask)].filter((part) => part !== "").join(" · ");
}
