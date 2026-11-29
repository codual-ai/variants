import type { Aspect, Keep, Platform, Reference, Selection, Tree } from "@codual/variants-core/browser";
import type { QuickAsk } from "./fixed.js";

/** Whether asks change one screen or a whole flow. */
export type Mode = "screen" | "flow";

/** A screen's picture: a quick sketch first, then the real render from the variant's code. */
export type ScreenImage =
  | { readonly kind: "sketch"; readonly src: string }
  | { readonly kind: "real"; readonly src: string; readonly seconds: number };

/** A box on a screen, as fractions (0 to 1) of the screen's width and height. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A part of a screen, read from its code, that the Selector can pick. */
export interface Region {
  readonly id: string;
  readonly label: string;
  /** Where it is on the screen; `null` when only the code locates it, so the Selector lists it instead. */
  readonly rect: Rect | null;
}

export interface PreviewScreen {
  /** The screen's name, as used in a `Selection`. */
  readonly id: string;
  /** `null` until a sketch or real render exists. */
  readonly image: ScreenImage | null;
  readonly regions: readonly Region[];
  /** Why the Selector has no parts here, when Codual can't read the screen's layout. */
  readonly layoutNote?: string;
}

/** One platform's screens for a variant: one in Screen mode, the flow's screens in order in Flow mode. */
export type PlatformScreens = Readonly<Partial<Record<Platform, readonly PreviewScreen[]>>>;

export interface VariantDetails {
  readonly name: string;
  /** What the variant bets on, in the agent's one sentence; empty when it gave none. */
  readonly summary: string;
  /** Whether the agent is fixing it after Codual's checks turned a draft down. */
  readonly isFixing: boolean;
  readonly screens: PlatformScreens;
  /** Seconds from the ask until the variant was ready; `null` before that. */
  readonly seconds: number | null;
}

/** Explore asks for several different variants; Refine makes one change to the variant being viewed. */
export type AskMode = "explore" | "refine";

/** One round of variants: what was asked, from which variant, with what kept, and what came back. */
export interface Ask {
  readonly id: string;
  readonly text: string;
  readonly mode: AskMode;
  /** The quick ask it came from, or `null` when it was typed. */
  readonly quickAsk: QuickAsk | null;
  readonly from: string;
  readonly selection: Selection;
  readonly keep: Keep;
  /** Every variant the ask started, replacements included. */
  readonly variants: readonly string[];
  /** How many variants were asked for; asks saved before replacements don't have it. */
  readonly count?: number;
  /** Why it ended short of its count: out of replacements or time, or stopped before it was done. */
  readonly ended?: "exhausted" | "interrupted";
  /** Seconds until every variant settled; `null` while some are still going. */
  readonly seconds: number | null;
}

/** A starting ask offered before the first one: its words, and what stays fixed and the mode that fit them. */
export interface Suggestion {
  readonly text: string;
  readonly fixed: Keep;
  readonly mode: Mode;
}

/** A screen or flow of the app that can be opened. */
export type AppScreen =
  | { readonly kind: "screen"; readonly id: string; readonly name: string; readonly variants: number }
  | { readonly kind: "flow"; readonly id: string; readonly name: string; readonly screens: number };

export interface Project {
  readonly name: string;
  readonly branch: string;
  /** The coding agent that makes the variants, such as "Coding agent". */
  readonly agent: string;
  readonly screens: readonly AppScreen[];
  /** That some screens weren't scanned, and why, when the scan left part of the project out. */
  readonly unscanned?: string;
}

interface AskRequestBase {
  readonly text: string;
  readonly quickAsk: QuickAsk | null;
  /** The variant the new variants grow from. */
  readonly from: string;
  readonly selection: Selection;
  readonly keep: Keep;
  /** Images or links to borrow a pattern or feel from, numbered from 1. */
  readonly references?: readonly Reference[];
}

/** An Explore ask says how many variants to make; a Refine ask always makes one. */
export type AskRequest =
  | (AskRequestBase & { readonly mode: "explore"; readonly count: number })
  | (AskRequestBase & { readonly mode: "refine" });

export interface VariantsSnapshot {
  readonly project: Project;
  /** The id of the open screen or flow. */
  readonly screen: string;
  readonly tree: Tree;
  /** The variant asks from outside the page grow from: the one a page shows, or the picked one. */
  readonly viewing: string;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly asks: readonly Ask[];
  /** The variant the agent last applied to the project, once it confirms; `null` before that. */
  readonly used: { readonly variant: string; readonly diffUrl: string } | null;
  /** What stays fixed on the open screen for the next ask, shared by everyone asking there. */
  readonly fixed: Keep;
  /** Asks to start from on the open screen, read from its code. */
  readonly suggestions: readonly Suggestion[];
  /** Why the last action failed, in a sentence; `null` when it didn't. */
  readonly error: string | null;
}

/**
 * Where the workspace gets its data and sends its actions: the local app wires it to the runner and the
 * renderer. `snapshot()` returns the same object until something changes, then `subscribe` listeners run.
 * Actions report their progress and failures through later snapshots.
 */
export interface VariantsSource {
  subscribe(onChange: () => void): () => void;
  snapshot(): VariantsSnapshot;
  open(screenId: string): void;
  ask(request: AskRequest): void;
  pick(variantId: string): void;
  use(variantId: string): void;
  /** Says which variant the page shows, so asks from outside the page grow from it too. */
  view(screenId: string, variantId: string): void;
  /** Fixes or frees one aspect on the open screen; an ask sets all of them to its own too. */
  fix(aspect: Aspect, isFixed: boolean): void;
  /** Asks the user's coding agent to search the web for examples to borrow style from; the signal cancels it. */
  find?: FindInspiration;
  /** Lets go of the last search's pictures, once the gallery no longer shows them. */
  clearFinds?(): void;
}

/** A real-world example the user's coding agent found, as the page shows it. */
export interface ShownFind {
  readonly title: string;
  /** Its source page. */
  readonly url: string;
  /** One line on what's worth borrowing. */
  readonly why: string;
  /** Its picture, saved by the host, at an address the page can load; absent when there's none. */
  readonly image?: string;
}

/** "Find more": the pages already shown, to skip, and the finds the user liked, to find more like. */
export interface MoreFinds {
  readonly seen: readonly string[];
  readonly liked: readonly ShownFind[];
}

/** Searches the web with the user's coding agent; the signal cancels it. */
export type FindInspiration = (
  query: string,
  signal: AbortSignal,
  more?: MoreFinds,
) => Promise<readonly ShownFind[]>;
