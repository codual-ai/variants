import type { Aspect, Keep, Platform, Reference, Selection, Tree } from "@codual/variants-core/browser";
import type { ChipAsk, QuickAsk } from "./fixed.js";

/** Whether asks change one screen or a whole flow. */
export type Mode = "screen" | "flow";

/** A screen's picture, drawn from the variant's real code, and how many seconds drawing it took. */
export interface ScreenImage {
  readonly src: string;
  readonly seconds: number;
}

/** A point, in pixels or in a layout's own units. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A box on a screen, as fractions (0 to 1) of the screen's width and height. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A part of a screen the Selector can pick: one of its code parts, or an area of the rendered screen. */
export interface Region {
  readonly id: string;
  /** Its name, only when it's clear to the person; `null` for an area with none. */
  readonly label: string | null;
  /** Where it is on the screen; `null` when only the code locates it, so the Selector lists it instead. */
  readonly rect: Rect | null;
  /** Whether it's one of the screen's code parts; an ask about an area describes the area instead. */
  readonly inCode: boolean;
}

export interface PreviewScreen {
  /** The screen's name, as used in a `Selection`. */
  readonly id: string;
  /** `null` until the picture is drawn. */
  readonly image: ScreenImage | null;
  readonly regions: readonly Region[];
  /** Why the Selector has no parts here, when Codual can't read the screen's layout. */
  readonly layoutNote?: string;
}

/** One platform's screens for a variant: one in Screen mode, the flow's screens in order in Flow mode. */
export type PlatformScreens = Readonly<Partial<Record<Platform, readonly PreviewScreen[]>>>;

/** What's being done for a preview, since when (ms since the epoch), and about how long it takes, if known. */
export interface PreviewStep {
  readonly name: "waiting" | "starting" | "building" | "preparing" | "opening" | "writing" | "drawing";
  readonly startedAt: number;
  readonly expectedMs?: number | undefined;
}

/**
 * Where a variant's preview is: waiting its turn (1 is next), being drawn since `startedAt` (ms since the epoch),
 * waiting while the agent writes its sample data, held up while another Codual window uses the simulator, drawn, or
 * failed with a short reason, the tool's own words for it, and whose code is at fault, when someone's is.
 */
export type PreviewPhase =
  | { readonly phase: "waiting"; readonly position: number; readonly step?: PreviewStep | undefined }
  | { readonly phase: "drawing"; readonly startedAt: number; readonly step?: PreviewStep | undefined }
  | { readonly phase: "writing"; readonly step?: PreviewStep | undefined }
  | { readonly phase: "blocked"; readonly reason: string }
  | { readonly phase: "ready" }
  | {
      readonly phase: "failed";
      readonly reason: string;
      readonly error?: string | undefined;
      readonly brokenIn?: "design" | "app" | undefined;
      readonly canLoadAgain?: true | undefined;
    };

/** Where the agent is with a design that crashed when it opened or didn't build; the source's `selfFix`. */
export type SelfFix =
  | { readonly kind: "fixing"; readonly error: string }
  | {
      readonly kind: "fixed";
      readonly tries: number;
      /** Where it's kept without the fix: the pull request or the saved branch made before it. */
      readonly unfixedCopy?:
        | { readonly kind: "pullRequest" }
        | { readonly kind: "branch"; readonly branch: string }
        | undefined;
    }
  | { readonly kind: "gaveUp" }
  | { readonly kind: "stoppedWorking" };

export interface VariantDetails {
  readonly name: string;
  /** What the variant bets on, in the agent's one sentence; empty when it gave none. */
  readonly summary: string;
  /** Whether the agent is fixing it after Codual's checks turned a draft down. */
  readonly isFixing: boolean;
  readonly screens: PlatformScreens;
  /** Seconds from the ask until the variant was ready; `null` before that. */
  readonly seconds: number | null;
  /** Where its preview is; absent while it is drafting, or when the source doesn't say. */
  readonly preview?: PreviewPhase;
  /** Absent unless it crashed when it opened or didn't build. */
  readonly selfFix?: SelfFix;
}

/** Explore asks for several different variants; Refine makes one change to the design being viewed. */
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
  /** Why it ended short of its count: out of replacements or time, cut off, or stopped by the user. */
  readonly ended?: "exhausted" | "interrupted" | "stopped";
  /** Seconds until every variant settled; `null` while some are still going. */
  readonly seconds: number | null;
  /** When it was asked, in ms since the epoch, when the source says. */
  readonly startedAt?: number;
  /** The references it was sent with, as kept by the source; asks made before they were kept don't have them. */
  readonly references?: readonly ShownReference[];
}

/** The asks waiting their turn on the open screen, the next first. */
export interface AskQueue {
  readonly asks: readonly Ask[];
  /** Whether it waits for Start, as after Codual restarted. */
  readonly isHeld: boolean;
}

/** An ask that ended with no variant, which is no round, and why. */
export interface EmptyAsk {
  readonly ask: Ask;
  readonly why: string;
  /** When `why` is the agent's own reply to an ask it couldn't design from, such as "Hello". */
  readonly isReply?: true;
}

/** A reference an ask was sent with, as the page shows it: an image at an address it can load, or a link. */
export type ShownReference =
  | { readonly kind: "image"; readonly src: string; readonly source?: string }
  | { readonly kind: "link"; readonly url: string };

/** A starting ask offered before the first one: its words, and what stays fixed and the mode that fit them. */
export interface Suggestion {
  readonly text: string;
  readonly fixed: Keep;
  readonly mode: Mode;
}

/** A screen or flow of the app that can be opened. */
export type AppScreen = {
  readonly id: string;
  /** As its code names it. */
  readonly name: string;
  /** What the host calls it, shown as it is; otherwise a readable form of its code's name shows. */
  readonly givenName?: string;
} & (
  | { readonly kind: "screen"; readonly variants: number }
  | { readonly kind: "flow"; readonly screens: number }
);

/** Whether pull requests can be opened for the project on GitHub (`repo` is "owner/name"), or why not, in a sentence. */
export type GithubStatus =
  | { readonly ok: true; readonly repo: string }
  | { readonly ok: false; readonly reason: string };

/** What a pull request would push, and where: shown to the user before anything is pushed. */
export interface PullRequestPlan {
  /** The branch that would be pushed, such as "design/warm-glow-table". */
  readonly branch: string;
  /** The project on GitHub, as "owner/name". */
  readonly repo: string;
  /** The branch the pull request would go into. */
  readonly base: string;
}

/** What goes with a request for a pull request. */
export interface CreatePullRequestOptions {
  /** When given, kept for the project: `false` once the user says not to ask again. */
  readonly asksBeforePullRequest?: boolean;
  /** The branch the user was told would be pushed, and the one it goes into; refused when either changed since. */
  readonly branch?: string;
  readonly base?: string;
}

/** A plan, or why there is none, in a sentence. */
export type PlanOutcome =
  | { readonly ok: true; readonly plan: PullRequestPlan }
  | { readonly ok: false; readonly reason: string };

export interface PullRequest {
  readonly number: number;
  readonly url: string;
  /** Merged ones stay their design's: the design is in the code now. */
  readonly state: "open" | "merged";
}

export interface Project {
  readonly name: string;
  readonly branch: string;
  /** The coding agent that makes the variants, such as "Coding agent". */
  readonly agent: string;
  readonly screens: readonly AppScreen[];
  /** Whether pull requests can be opened for the project on GitHub, or why not; `null` until that is known. */
  readonly github: GithubStatus | null;
  /** Whether to ask before pushing a design to GitHub: until the user says not to, for this project. */
  readonly asksBeforePullRequest: boolean;
  /** That some screens weren't scanned, and why, when the scan left part of the project out. */
  readonly unscanned?: string;
}

interface AskRequestBase {
  readonly text: string;
  readonly quickAsk: ChipAsk | null;
  /** The variant the new variants grow from. */
  readonly from: string;
  readonly selection: Selection;
  /** What the page calls the screen, so the agent can tell whether the ask is about it. */
  readonly screenName?: string;
  readonly keep: Keep;
  /** Whether `keep` is for this ask alone, leaving what's locked as it was, as for a starter ask or an Ask again. */
  readonly keepOnce?: true;
  /** Images or links to borrow a pattern or feel from, numbered from 1. */
  readonly references?: readonly Reference[];
}

/** An Explore ask says how many variants to make; a Refine ask always makes one. */
export type WordedAskRequest =
  | (AskRequestBase & { readonly mode: "explore"; readonly count: number })
  | (AskRequestBase & { readonly mode: "refine" });

/**
 * What the page asks. A redo makes another take on `from`, with everything else from the ask that made it; it is kept
 * as a Refine with the quick ask "redo".
 */
export type AskRequest = WordedAskRequest | { readonly mode: "redo"; readonly from: string };

export interface VariantsSnapshot {
  readonly project: Project;
  /** The id of the open screen or flow. */
  readonly screen: string;
  /** The variants; its `current` is the one last put on a phone, in any window, which the screen opens on. */
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  /** The asks over and the one running, in the order they started. */
  readonly asks: readonly Ask[];
  readonly queue: AskQueue;
  /** The latest ask on this screen that made nothing, until it's dismissed or another is sent; not among `asks`. */
  readonly emptyAsk: EmptyAsk | null;
  /** The branch each of the open screen's variants was saved as, by its id. */
  readonly saved: Readonly<Record<string, string>>;
  /** The variant whose save Undo can still take back, right after Save as branch; `null` when none. */
  readonly undoableSave: string | null;
  /** The pull request, open or merged, of each of the open screen's variants, by its id. */
  readonly pullRequests: Readonly<Record<string, PullRequest>>;
  /** The open screen's starred variants. */
  readonly starred: readonly string[];
  /** The archived rounds, by their asks' ids; their asks still come, so no number changes. */
  readonly archived: readonly string[];
  /** The rounds that can't be archived now, and why. */
  readonly notArchivable: Readonly<Record<string, string>>;
  /** What stays fixed on the open screen for the next ask, shared by everyone asking there. */
  readonly fixed: Keep;
  /** Asks to start from on the open screen, read from its code. */
  readonly suggestions: readonly Suggestion[];
  /** Why the last action failed, in a sentence; `null` when it didn't. */
  readonly error: string | null;
}

/**
 * How an action went, once the source has taken it or refused it: done (an ask with the id of the ask it started),
 * or refused, with why in a sentence.
 */
export type ActionOutcome =
  | { readonly ok: true; readonly askId?: string }
  | { readonly ok: false; readonly reason: string };

/**
 * Where the workspace gets its data and sends its actions: the local app wires it to the runner and the
 * renderer. `snapshot()` returns the same object until something changes, then `subscribe` listeners run.
 * Actions report their progress and failures through later snapshots; `ask`, `use`, `stop` and `undoUse` may also
 * resolve with how they went, which the page then trusts over the snapshots.
 */
export interface VariantsSource {
  subscribe(onChange: () => void): () => void;
  snapshot(): VariantsSnapshot;
  open(screenId: string): void;
  ask(request: AskRequest): Promise<ActionOutcome> | undefined;
  /** Says which variant is on the phone, so asks from the chat grow from it too, and the screen opens on it again. */
  pick(screenId: string, variantId: string): void;
  use(variantId: string): Promise<ActionOutcome> | undefined;
  /** Deletes the branch a variant was just saved as, while it is as saving left it; refused with why otherwise. */
  undoUse?(variantId: string): Promise<ActionOutcome> | undefined;
  /**
   * Opens a pull request for a variant on GitHub, saving it as a branch first when it isn't; `asksBeforePullRequest` is
   * kept for the project. Absent when the source can't.
   */
  createPullRequest?(
    variantId: string,
    options: CreatePullRequestOptions,
  ): Promise<ActionOutcome> | undefined;
  /** What a pull request for a variant would push, and where, as things are now; refused with why otherwise. */
  planPullRequest?(variantId: string): Promise<PlanOutcome> | undefined;
  /** Load again: draws a variant's preview again, after the simulator failed it every time. */
  retryPreview?(variantId: string): void;
  /** Rebuild app: builds the app again and draws its previews inside it; absent when the source can't. */
  rebuildApp?(): void;
  /** Fix it: starts one run of the agent to fix a design that crashes when it opens. */
  fixDesign?(variantId: string): Promise<ActionOutcome> | undefined;
  /** Where a variant's code changes can be read, as a patch, when the source can say. */
  diffUrl?(variantId: string): string;
  /** Stops an ask still running, keeping the variants that are ready. */
  stop?(askId: string): Promise<ActionOutcome> | undefined;
  /** Start: starts a queue that waits for it, with its first ask. */
  startQueue(askId: string): Promise<ActionOutcome> | undefined;
  /** Takes an ask out of the queue before it starts. */
  unqueue(askId: string): Promise<ActionOutcome> | undefined;
  /** Lets go of an ask that made nothing. */
  dismissEmptyAsk(askId: string): void;
  /** Names a variant; an empty name gives back the agent's own. Resolves once it's taken, or with why it wasn't. */
  rename?(screenId: string, variantId: string, name: string): Promise<ActionOutcome>;
  /** Stars a variant, or takes its star away. Resolves once it's saved, or with why it wasn't. */
  star?(screenId: string, variantId: string, isStarred: boolean): Promise<ActionOutcome>;
  /** Archives rounds, by their asks' ids, or restores them. Resolves once it's saved, or with why it wasn't. */
  archive?(screenId: string, rounds: readonly string[], isArchived: boolean): Promise<ActionOutcome>;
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
