import {
  findSchema,
  keepSchema,
  MAX_FINDS,
  MAX_REFERENCES,
  platformSchema,
  referencesSchema,
  selectionSchema,
  treeSchema,
} from "@codual/variants-core/browser";
import { z } from "zod";

/** The query naming a page's own event stream (`?page=<id>`): when its last stream closes, its view ends. */
export const PAGE_STREAM = "page";

/** The local API between the page and the server, checked on both ends; its shapes are `@codual/variants-react`'s. */
export const API = {
  events: "/api/events",
  open: "/api/open",
  ask: "/api/ask",
  pick: "/api/pick",
  use: "/api/use",
  diff: "/api/diff",
  find: "/api/find",
  clearFinds: "/api/find/clear",
  findPictures: "/api/finds/",
  fixed: "/api/fixed",
  view: "/api/view",
  previews: "/api/previews/",
} as const;

const MIN_EXPLORE = 1;
// Enough for every page a long session of "Find more" shows.
const MAX_SEEN = 500;
const MAX_EXPLORE = 5;

const modeSchema = z.enum(["screen", "flow"]);
const askModeSchema = z.enum(["explore", "refine"]);
const quickAskSchema = z.union([
  z.enum(["new-concepts", "new-designs"]),
  // Asks saved before concepts, when the quick asks named the aspect they freed.
  z.enum(["new-looks", "new-layouts", "new-journeys"]).transform(() => "new-designs" as const),
]);

const rectSchema = z.strictObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

export const regionSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  rect: rectSchema.nullable(),
});

const screenImageSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("sketch"), src: z.string() }),
  z.strictObject({ kind: z.literal("real"), src: z.string(), seconds: z.number().nonnegative() }),
]);

const previewScreenSchema = z.strictObject({
  id: z.string().min(1),
  image: screenImageSchema.nullable(),
  regions: z.array(regionSchema),
  layoutNote: z.string().min(1).exactOptional(),
});

const variantDetailsSchema = z.strictObject({
  name: z.string(),
  summary: z.string(),
  isFixing: z.boolean(),
  screens: z.partialRecord(platformSchema, z.array(previewScreenSchema)),
  seconds: z.number().nonnegative().nullable(),
});

export const askSchema = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1),
  mode: askModeSchema,
  quickAsk: quickAskSchema.nullable(),
  from: z.string().min(1),
  selection: selectionSchema,
  keep: keepSchema,
  variants: z.array(z.string().min(1)),
  /** How many variants were asked for; asks saved before replacements don't have it. */
  count: z.int().min(MIN_EXPLORE).max(MAX_EXPLORE).exactOptional(),
  /**
   * Why the ask ended short of its count: no replacements or time were left ("exhausted"), or its agent or
   * Codual stopped before it was done ("interrupted"). Absent when it wasn't short.
   */
  ended: z.enum(["exhausted", "interrupted"]).exactOptional(),
  seconds: z.number().nonnegative().nullable(),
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
  }),
  screen: z.string().min(1),
  tree: treeSchema,
  viewing: z.string().min(1),
  details: z.record(z.string(), variantDetailsSchema),
  asks: z.array(askSchema),
  used: z.strictObject({ variant: z.string(), diffUrl: z.string() }).nullable(),
  fixed: keepSchema,
  suggestions: z.array(suggestionSchema),
  error: z.string().nullable(),
});

const askBase = {
  text: z.string().trim().min(1),
  quickAsk: quickAskSchema.nullable(),
  from: z.string().min(1),
  selection: selectionSchema,
  keep: keepSchema,
  references: referencesSchema.exactOptional(),
};

export const askRequestSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    ...askBase,
    mode: z.literal("explore"),
    count: z.int().min(MIN_EXPLORE).max(MAX_EXPLORE),
  }),
  z.strictObject({ ...askBase, mode: z.literal("refine") }),
]);

/** The status of an action the workspace refused; its reason is in the snapshot as well as the response. */
export const REFUSED = 409;

/** What an ask's request answers with once its run has started. */
export const startedAskSchema = z.strictObject({
  id: z.string().min(1),
  variants: z.array(z.string().min(1)),
});

export const openRequestSchema = z.strictObject({ screen: z.string().min(1) });
export const variantRequestSchema = z.strictObject({ variant: z.string().min(1) });
export const viewRequestSchema = z.strictObject({
  page: z.string().min(1).max(64),
  screen: z.string().min(1),
  variant: z.string().min(1),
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
export type AskRequestBody = z.infer<typeof askRequestSchema>;
export type StartedAsk = z.infer<typeof startedAskSchema>;
export type RegionRecord = z.infer<typeof regionSchema>;
export type SuggestionRecord = z.infer<typeof suggestionSchema>;
