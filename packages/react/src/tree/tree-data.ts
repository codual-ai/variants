import type { Platform, Variant } from "@codual/variants-core/browser";
import { askText, quoted, roundLabel } from "../ask-rounds.js";
import { askedAt } from "../asked-at.js";
import type { QueueActions } from "../asks/queue-buttons.js";
import type { RoundActions } from "../asks/round-actions.js";
import type { StarterAsksProps } from "../asks/starter-asks.js";
import { isRunning, type ShownAsk } from "../shown-asks.js";
import type { PullRequest, VariantDetails } from "../types.js";
import { canPreview } from "../variant-state.js";
import type { Stars } from "../workspace/use-stars.js";
import type { Outline } from "./outline.js";
import type { Archive } from "./use-archive.js";
import type { Versions } from "./versions.js";

/** What the tree and the round section share, worked out once per render. */
export interface TreeData {
  readonly outline: Outline;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly platform: Platform;
  readonly byId: ReadonlyMap<string, Variant>;
  /** The titles more than one round has, which then add a variant's name to tell them apart. */
  readonly repeatedTitles: ReadonlySet<string>;
  /** Your current screen. */
  readonly root: Variant;
  /**
   * The screen a round grew from, which its cards start with as "Original": the design it was asked from, or the
   * nearest kept one up its path once that is archived, by the same rule as the phone.
   */
  readonly originalOf: (ask: ShownAsk) => Variant;
  /** Whether the rounds start with your current screen, its row and its card; a host's live phone may show it instead. */
  readonly showsCurrentScreen: boolean;
  /** Whether what the design on the phone changed shows under its cards, and as a reply in the thread. */
  readonly showsNote: boolean;
  /** The round that made the variant on the phone; `null` while it shows your current screen. */
  readonly phoneRound: string | null;
  /** The variant on the phone, and its design's versions; `null` when it has none. */
  readonly previewing: string;
  readonly versions: Versions | null;
  readonly roundActions: (ask: ShownAsk) => RoundActions;
  readonly queueActions: (ask: ShownAsk) => QueueActions;
  /** The asks to start from on your current screen. */
  readonly starters: StarterAsksProps;
  /** The variants' stars; `null` when the source can't star. */
  readonly stars: Pick<Stars, "starred" | "toggle"> | null;
  /** The branch each variant was saved as, by its id. */
  readonly saved: Readonly<Record<string, string>>;
  /** Each variant's pull request, open or merged, by its id. */
  readonly pullRequests: Readonly<Record<string, PullRequest>>;
  /** Archive; `null` when the source can't archive. */
  readonly archive: Archive | null;
  /** Whether Compare is on, so picking a card or a round leaves the phone as it is. */
  readonly isComparing: boolean;
  /** The design compared with the one on the phone; `null` when none is. */
  readonly compared: string | null;
  /** Puts a variant on the phone, or beside it while comparing. */
  readonly onPreview: (variantId: string) => void;
  /** Draws a preview again, once the simulator failed it every time; absent when the source can't. */
  readonly onLoadAgain: ((variantId: string) => void) | undefined;
}

/** What a round that didn't run to its end says on its row. */
const ENDED_EARLY = { exhausted: "", interrupted: "Stopped early", stopped: "Stopped" } as const;

/** What a round asked, apart from every other's: a Refine's is of one variant. */
const titleKey = (ask: ShownAsk) => `${ask.mode === "refine" ? ask.from : ""}\n${askText(ask)}`;

/** What each round asked for that another round asked for too. */
export function repeatedTitles(asks: readonly ShownAsk[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const ask of asks) {
    const title = titleKey(ask);
    if (seen.has(title)) repeated.add(title);
    seen.add(title);
  }
  return repeated;
}

/** These variants, or the ones still here. */
export const variantsIn = (data: TreeData, ids: readonly string[]): readonly Variant[] =>
  ids.flatMap((id) => data.byId.get(id) ?? []);

/** The names of a round's variants that are ready. */
const readyNames = (data: TreeData, ask: ShownAsk): readonly string[] =>
  variantsIn(data, ask.variants)
    .filter(canPreview)
    .map((variant) => nameOf(data, variant.id));

/** "1 of 3 ready" while a round is still being made; nothing once it is done. */
export const roundStatus = (data: TreeData, ask: ShownAsk) =>
  isRunning(ask) ? `${readyNames(data, ask).length} of ${ask.wanted} ready` : "";

export const nameOf = (data: TreeData, id: string) => data.details[id]?.name ?? id;

/** What a round asked: a Refine's starts with what it refined, as in "Warm glow table: Make the glow warmer". */
export const askTitle = (data: TreeData, ask: ShownAsk) => withRefined(data, ask, askText(ask));

function withRefined(data: TreeData, { mode, from }: ShownAsk, words: string): string {
  if (mode !== "refine") return words;
  return `${from === data.root.id ? "Your current screen" : nameOf(data, from)}: ${words}`;
}

/** What an ask grew from, mid-sentence: "Warm glow table", or "your current screen". */
export const fromName = (data: TreeData, { from }: ShownAsk) =>
  from === data.root.id ? "your current screen" : nameOf(data, from);

/** What tells a round's title from another's that asked the same: ": Big hand on a tray", or nothing. */
function titleSuffix(data: TreeData, ask: ShownAsk): string {
  const [first] = data.repeatedTitles.has(titleKey(ask)) ? readyNames(data, ask) : [];
  return first === undefined ? "" : `: ${first}`;
}

/** A round's title: what was asked, and its first ready variant's name when another round asked the same. */
export const roundTitle = (data: TreeData, ask: ShownAsk) =>
  `${askTitle(data, ask)}${titleSuffix(data, ask)}`;

/** "from 1.1.2" on a round whose parent isn't the row it is nested under, so nothing else in the tree says it. */
function originWords({ outline }: TreeData, { place }: ShownAsk): string {
  if (place.parent === null || place.parent === place.under) return "";
  const parent = outline.rounds.get(place.parent)?.place.number;
  return parent === undefined ? "" : `from ${parent}`;
}

const timeWords = ({ startedAt }: ShownAsk) => (startedAt === undefined ? "" : askedAt(startedAt));

const joined = (...parts: readonly string[]) => parts.filter((part) => part !== "").join(" · ");

/** "Stopped": how a round ended early; or nothing. */
const endWords = ({ ended }: ShownAsk) => (ended === undefined ? "" : ENDED_EARLY[ended]);

/** Why a round can't be archived, while choosing what to; else nothing. */
const whyNotWords = ({ archive }: TreeData, { id }: ShownAsk) =>
  (archive?.mode === "choosing" ? archive.whyNot(id) : undefined) ?? "";

/**
 * A row's second line: why it can't be archived while choosing, what a queued ask waits for, how far the round is, or
 * where it grew from, how it ended early, and when it was asked.
 */
export function rowWords(data: TreeData, ask: ShownAsk): string {
  const whyNot = whyNotWords(data, ask);
  if (whyNot !== "") return whyNot;
  if (ask.isQueued) return data.queueActions(ask).words;
  if (ask.seconds === null) return roundStatus(data, ask);
  return joined(originWords(data, ask), endWords(ask), timeWords(ask));
}

/** A round in words, for screen readers and its tooltip: "Round 1.2 · “Calmer” · from Warm glow table · Nov 30, …". */
export function roundWords(data: TreeData, ask: ShownAsk): string {
  const words = quoted(askText(ask), ask.quickAsk === null);
  const title = `${withRefined(data, ask, words)}${titleSuffix(data, ask)}`;
  const origin = originWords(data, ask);
  const name = ask.mode === "refine" ? "" : nameOf(data, ask.from);
  const from = origin === "" && name !== "" ? `from ${name}` : joined(origin, name);
  const status = ask.isQueued ? data.queueActions(ask).words : roundStatus(data, ask) || endWords(ask);
  const archived = ask.isArchived ? "archived" : whyNotWords(data, ask);
  return joined(roundLabel(ask), title, from, timeWords(ask), status, archived);
}
