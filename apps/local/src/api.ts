import {
  EXPLORE_COUNT_RULE,
  findSchema,
  isPullRequestUrl,
  keepSchema,
  MAX_EXPLORE,
  MAX_FINDS,
  MAX_REFERENCES,
  MAX_VARIANT_NAME,
  MIN_EXPLORE,
  platformSchema,
  referencesSchema,
  screenNameSchema,
  selectionSchema,
  treeSchema,
  webUrlSchema,
} from "@codual/variants-core/browser";
import { z } from "zod";

/** The local API between the page and the server, checked on both ends; its shapes are `@codual/variants-react`'s. */
export const API = {
  events: "/api/events",
  open: "/api/open",
  ask: "/api/ask",
  pick: "/api/pick",
  use: "/api/use",
  undoUse: "/api/use/undo",
  pullRequest: "/api/pull-request",
  planPullRequest: "/api/pull-request/plan",
  checkGithub: "/api/github",
  diff: "/api/diff",
  commits: "/api/commits",
  find: "/api/find",
  clearFinds: "/api/find/clear",
  findPictures: "/api/finds/",
  references: "/api/references/",
  fixed: "/api/fixed",
  rename: "/api/rename",
  star: "/api/star",
  archive: "/api/archive",
  stop: "/api/stop",
  dismissEmptyAsk: "/api/ask/dismiss",
  startQueue: "/api/queue/start",
  unqueue: "/api/queue/remove",
  retryPreview: "/api/preview/retry",
  fixDesign: "/api/preview/fix",
  rebuildApp: "/api/app/rebuild",
  previews: "/api/previews/",
} as const;

// Enough for every page a long session of "Find more" shows.
const MAX_SEEN = 500;

const modeSchema = z.enum(["screen", "flow"]);
const askModeSchema = z.enum(["explore", "refine"]);
const chipAskSchema = z.union([
  z.enum(["new-concepts", "new-designs"]),
  // Asks saved before concepts, when the quick asks named the aspect they freed.
  z.enum(["new-looks", "new-layouts", "new-journeys"]).transform(() => "new-designs" as const),
]);
/** An ask made with one click: a chip's, or Redo's. */
const quickAskSchema = z.union([chipAskSchema, z.literal("redo")]);

const rectSchema = z.strictObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

export const regionSchema = z.strictObject({
  id: z.string().min(1),
  /** A name only when it's clear to the person; `null` for an area with none. */
  label: z.string().min(1).nullable(),
  rect: rectSchema.nullable(),
  /** Whether it's one of the screen's code parts; an area isn't, so an ask about it describes the area instead. */
  inCode: z.boolean().default(true),
});

const screenImageSchema = z.strictObject({ src: z.string(), seconds: z.number().nonnegative() });

const previewScreenSchema = z.strictObject({
  id: z.string().min(1),
  image: screenImageSchema.nullable(),
  regions: z.array(regionSchema),
  layoutNote: z.string().min(1).exactOptional(),
});

const previewStepSchema = z.strictObject({
  name: z.enum(["waiting", "starting", "building", "preparing", "opening", "writing", "drawing"]),
  startedAt: z.number().nonnegative(),
  /** About how long it takes; left out when it isn't known, such as for an app's first build. */
  expectedMs: z.number().positive().optional(),
});
export type PreviewStep = z.infer<typeof previewStepSchema>;
export type PreviewStepName = PreviewStep["name"];

/**
 * Where a variant's preview is, live: waiting its turn, being drawn, waiting for its sample data, held up by another
 * Codual process on the simulator, drawn, or failed. Only drawn and failed are ever saved.
 */
export const previewPhaseSchema = z.discriminatedUnion("phase", [
  z.strictObject({
    phase: z.literal("waiting"),
    position: z.int().min(1),
    step: previewStepSchema.optional(),
  }),
  z.strictObject({
    phase: z.literal("drawing"),
    startedAt: z.number().nonnegative(),
    step: previewStepSchema.optional(),
  }),
  z.strictObject({ phase: z.literal("writing"), step: previewStepSchema.optional() }),
  z.strictObject({ phase: z.literal("blocked"), reason: z.string().min(1) }),
  z.strictObject({ phase: z.literal("ready") }),
  z.strictObject({
    phase: z.literal("failed"),
    reason: z.string(),
    /** The compiler's or the app's own words, when there are some to show. */
    error: z.string().optional(),
    /** Whose code is at fault: the design's, which Fix it repairs, or the user's own app's. */
    brokenIn: z.enum(["design", "app"]).optional(),
    canLoadAgain: z.literal(true).optional(),
  }),
]);

/** Where the agent is with a design that crashed when it opened or didn't build: fixing, fixed, given up, or stopped working. */
const selfFixSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("fixing"), error: z.string().min(1) }),
  z.strictObject({
    kind: z.literal("fixed"),
    tries: z.int().min(1),
    /** Where the design is kept without the fix: the pull request or the saved branch made from it before. */
    unfixedCopy: z
      .discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("pullRequest") }),
        z.strictObject({ kind: z.literal("branch"), branch: z.string().min(1) }),
      ])
      .exactOptional(),
  }),
  z.strictObject({ kind: z.literal("gaveUp") }),
  z.strictObject({ kind: z.literal("stoppedWorking") }),
]);

const variantDetailsSchema = z.strictObject({
  name: z.string(),
  summary: z.string(),
  isFixing: z.boolean(),
  screens: z.partialRecord(platformSchema, z.array(previewScreenSchema)),
  seconds: z.number().nonnegative().nullable(),
  /** Where its preview is; absent while it is drafting, or when nothing is drawing it. */
  preview: previewPhaseSchema.exactOptional(),
  /** Absent unless it crashed when it opened or didn't build. */
  selfFix: selfFixSchema.exactOptional(),
});

const SAVED_IMAGE_NAME = "[0-9a-f]{64}\\.(png|jpeg|webp)";
/** A saved image's file: the hash of its bytes and its type, so the same image is kept once. */
export const SAVED_IMAGE_FILE = new RegExp(`^${SAVED_IMAGE_NAME}$`);
const SHOWN_IMAGE = new RegExp(`^${API.references}${SAVED_IMAGE_NAME}$`);

const linkReferenceSchema = z.strictObject({ kind: z.literal("link"), url: webUrlSchema });

/** A reference as an ask keeps it: an image by its file in Codual's folder, named by its content, or a link. */
export const savedReferenceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("image"),
    file: z.string().regex(SAVED_IMAGE_FILE),
    source: webUrlSchema.exactOptional(),
  }),
  linkReferenceSchema,
]);

/** A reference as the page gets it: an image at an address this server serves, or a link. */
const shownReferenceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("image"),
    src: z.string().regex(SHOWN_IMAGE),
    source: webUrlSchema.exactOptional(),
  }),
  linkReferenceSchema,
]);

const askFields = {
  id: z.string().min(1),
  text: z.string().min(1),
  mode: askModeSchema,
  quickAsk: quickAskSchema.nullable(),
  from: z.string().min(1),
  selection: selectionSchema,
  /** What the page called the screen as it was sent, for its agent; redos, chat asks and older asks don't have it. */
  screenName: screenNameSchema.exactOptional(),
  keep: keepSchema,
  variants: z.array(z.string().min(1)),
  /** How many variants were asked for; 1 for a refine, and for explores saved when they could make 1. Asks saved
   * before replacements don't have it. */
  count: z.int().min(1).max(MAX_EXPLORE).exactOptional(),
  /**
   * Why the ask ended short of its count: no replacements or time were left ("exhausted"), its agent or Codual
   * stopped before it was done ("interrupted"), or the user stopped it ("stopped"). Absent when it wasn't short.
   */
  ended: z.enum(["exhausted", "interrupted", "stopped"]).exactOptional(),
  seconds: z.number().nonnegative().nullable(),
  /** When it was asked, in ms since the epoch; asks saved before it was kept don't have it. */
  startedAt: z.number().nonnegative().exactOptional(),
};

/** An ask as it's saved; asks saved before references were kept don't have them. */
export const savedAskSchema = z.strictObject({
  ...askFields,
  references: z.array(savedReferenceSchema).max(MAX_REFERENCES).exactOptional(),
});

export const askSchema = z.strictObject({
  ...askFields,
  references: z.array(shownReferenceSchema).max(MAX_REFERENCES).exactOptional(),
});

/** A pull request on GitHub: its number and where to read it. */
export const pullRequestSchema = z.strictObject({
  number: z.int().positive(),
  /** Opened as a link, so only ever a pull request's own address on GitHub. */
  url: z.string().refine(isPullRequestUrl, "Not a pull request's address on GitHub."),
  /** Ones saved before the state was kept are open. */
  state: z.enum(["open", "merged"]).default("open"),
});

/** What a pull request for a variant would push, and where, for the page to show before it asks. */
export const pullRequestPlanSchema = z.strictObject({
  /** The one the variant is saved as, or the one saving would make. */
  branch: z.string().min(1),
  /** "owner/name" on GitHub. */
  repo: z.string().min(1),
  /** The branch checked out now, which the pull request would go into. */
  base: z.string().min(1),
});

const appScreenSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("screen"), id: z.string(), name: z.string(), variants: z.int() }),
  z.strictObject({ kind: z.literal("flow"), id: z.string(), name: z.string(), screens: z.int() }),
]);

const suggestionSchema = z.strictObject({
  text: z.string().min(1),
  fixed: keepSchema,
  mode: modeSchema,
});

export const snapshotSchema = z.strictObject({
  project: z.strictObject({
    name: z.string(),
    branch: z.string(),
    agent: z.string(),
    /** Whether the user's coding agent can search the web for inspiration. */
    canFind: z.boolean(),
    screens: z.array(appScreenSchema),
    unscanned: z.string().min(1).exactOptional(),
    /** Whether Codual can open pull requests on GitHub for the project, or why not; `null` until it has checked. */
    github: z
      .discriminatedUnion("ok", [
        z.strictObject({ ok: z.literal(true), repo: z.string().min(1) }),
        z.strictObject({ ok: z.literal(false), reason: z.string().min(1) }),
      ])
      .nullable(),
    /** Whether the page asks the user before it pushes a design to GitHub. */
    asksBeforePullRequest: z.boolean(),
  }),
  screen: z.string().min(1),
  tree: treeSchema,
  details: z.record(z.string(), variantDetailsSchema),
  asks: z.array(askSchema),
  /** The asks waiting to start on this screen, the next first, and whether they wait for Start. */
  queue: z.strictObject({ asks: z.array(askSchema), isHeld: z.boolean() }),
  /**
   * The latest ask on this screen that made nothing, and why, or the agent's reply to it; once it's dismissed or
   * another ask is sent, the one before it, or `null`.
   */
  emptyAsk: z
    .strictObject({ ask: askSchema, why: z.string().min(1), isReply: z.literal(true).exactOptional() })
    .nullable(),
  /** The branch each of the open screen's variants was saved as, by its id. */
  saved: z.record(z.string(), z.string().min(1)),
  /** The variant whose save Undo can still take back; `null` when none. */
  undoableSave: z.string().min(1).nullable(),
  /** The pull request opened for each of the open screen's variants, by its id. */
  pullRequests: z.record(z.string(), pullRequestSchema),
  /** The open screen's starred variants that are still shown. */
  starred: z.array(z.string().min(1)),
  /** The archived rounds, by their asks' ids; their asks still come, so no number changes. */
  archived: z.array(z.string().min(1)),
  /** The rounds that can't be archived now, and why. */
  notArchivable: z.record(z.string(), z.string().min(1)),
  fixed: keepSchema,
  suggestions: z.array(suggestionSchema),
  error: z.string().nullable(),
});

const askBase = {
  text: z.string().trim().min(1),
  quickAsk: chipAskSchema.nullable(),
  from: z.string().min(1),
  selection: selectionSchema,
  /** What the page calls the screen, as its screen list shows it. */
  screenName: screenNameSchema.exactOptional(),
  keep: keepSchema,
  /** `keep` is for this ask alone, leaving what's locked as it was. */
  keepOnce: z.literal(true).exactOptional(),
  references: referencesSchema.exactOptional(),
};

/** An ask with its words, locks and section: any but a redo, which takes them from the ask that made its variant. */
export const wordedAskSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    ...askBase,
    mode: z.literal("explore"),
    count: z.int().min(MIN_EXPLORE, EXPLORE_COUNT_RULE).max(MAX_EXPLORE, EXPLORE_COUNT_RULE),
  }),
  z.strictObject({ ...askBase, mode: z.literal("refine") }),
]);

/** What kind of ask it is: an explore, a refine, or a redo, which is saved as a refine. */
export const askKind = ({
  quickAsk,
  mode,
}: {
  readonly quickAsk: string | null;
  readonly mode: z.infer<typeof askModeSchema>;
}) => (quickAsk === "redo" ? ("redo" as const) : mode);

export const askRequestSchema = z.discriminatedUnion("mode", [
  ...wordedAskSchema.options,
  z.strictObject({ mode: z.literal("redo"), from: z.string().min(1) }),
]);

export { MAX_QUEUED } from "@codual/variants-core/browser";

/** The status of an action the workspace refused; its reason is in the snapshot as well as the response. */
export const REFUSED = 409;

/** What an ask's request answers with once its run has started; with no variants, it's in the queue. */
export const startedAskSchema = z.strictObject({
  id: z.string().min(1),
  variants: z.array(z.string().min(1)),
});

export const openRequestSchema = z.strictObject({ screen: z.string().min(1) });
export const variantRequestSchema = z.strictObject({ variant: z.string().min(1) });

/** A full commit id: SHA-1's 40 characters or SHA-256's 64. */
const commitSchema = z.string().regex(/^[0-9a-f]{40}([0-9a-f]{24})?$/);
/**
 * Where a design's code is in the app's own git: `base`, the commit its screen's designs grew from, and `design`,
 * the commit of its branch. A tool can merge the design into code that has moved on since `base`.
 */
export const designCommitsSchema = z.strictObject({ base: commitSchema, design: commitSchema });
export type DesignCommits = z.infer<typeof designCommitsSchema>;
export const pullRequestRequestSchema = z.strictObject({
  variant: z.string().min(1),
  /** When given, kept for the project: `false` once the user says not to ask again. */
  asksBeforePullRequest: z.boolean().exactOptional(),
  /** The plan the page showed the user; refused when either part changed since. */
  branch: z.string().min(1).exactOptional(),
  base: z.string().min(1).exactOptional(),
});
/** An ask to stop, to start or take out of the queue, or one that made nothing to let go of. */
export const askIdRequestSchema = z.strictObject({ ask: z.string().min(1) });
/** A variant put on a screen's phone. */
export const pickRequestSchema = z.strictObject({ screen: z.string().min(1), variant: z.string().min(1) });

/** A name the person gave a variant: one line, trimmed; empty for none. */
const givenNameSchema = z
  .string()
  .trim()
  .max(MAX_VARIANT_NAME)
  .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u);

/** The names the person gave variants, by id. */
export const namesSchema = z.record(z.string(), givenNameSchema.min(1));

/** Names a variant; an empty name goes back to the agent's. */
export const renameRequestSchema = z.strictObject({
  screen: z.string().min(1),
  variant: z.string().min(1),
  name: givenNameSchema,
});

/** Stars a variant, or takes its star away. */
export const starRequestSchema = z.strictObject({
  screen: z.string().min(1),
  variant: z.string().min(1),
  starred: z.boolean(),
});

/** Archives rounds, by their asks' ids, or restores them. */
export const archiveRequestSchema = z.strictObject({
  screen: z.string().min(1),
  rounds: z.array(z.string().min(1)).min(1),
  archived: z.boolean(),
});

/** A find as the page gets it: its picture, when Codual saved one, served by this server. */
export const shownFindSchema = findSchema.omit({ imageUrl: true }).extend({
  image: z
    .string()
    .regex(/^\/api\/finds\/[\w-]+\.(png|jpeg|webp)$/)
    .exactOptional(),
});
export const shownFindsSchema = z.array(shownFindSchema).max(MAX_FINDS);
export type ShownFind = z.infer<typeof shownFindSchema>;

/** A search; "Find more" skips the pages already shown and is steered by the finds the user liked. */
export const findRequestSchema = z.strictObject({
  query: z.string().trim().min(1).max(200),
  more: z
    .strictObject({
      seen: z.array(findSchema.shape.url).max(MAX_SEEN),
      liked: z.array(shownFindSchema).max(MAX_REFERENCES),
    })
    .exactOptional(),
});
export const fixedRequestSchema = z.strictObject({ aspect: keepSchema.keyof(), fixed: z.boolean() });

export type Snapshot = z.infer<typeof snapshotSchema>;
export type SavedReference = z.infer<typeof savedReferenceSchema>;
export type AskRequestBody = z.infer<typeof askRequestSchema>;
export type WordedAsk = z.infer<typeof wordedAskSchema>;
export type StartedAsk = z.infer<typeof startedAskSchema>;
export type PullRequestPlan = z.infer<typeof pullRequestPlanSchema>;
export type RegionRecord = z.infer<typeof regionSchema>;
export type PreviewPhase = z.infer<typeof previewPhaseSchema>;
export type SelfFix = z.infer<typeof selfFixSchema>;
export type SuggestionRecord = z.infer<typeof suggestionSchema>;
