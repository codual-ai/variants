import { keepSchema, platformSchema, selectionSchema, treeSchema } from "@variance/core/browser";
import { z } from "zod";

/** The local API between the page and the server, checked on both ends; its shapes are `@variance/react`'s. */
export const API = {
  events: "/api/events",
  open: "/api/open",
  ask: "/api/ask",
  pick: "/api/pick",
  use: "/api/use",
  diff: "/api/diff",
  previews: "/api/previews/",
} as const;

const MIN_EXPLORE = 1;
const MAX_EXPLORE = 5;

const modeSchema = z.enum(["screen", "flow"]);
const askModeSchema = z.enum(["explore", "refine"]);
const quickAskSchema = z.enum(["new-looks", "new-layouts", "new-journeys"]);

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
    screens: z.array(appScreenSchema),
    unscanned: z.string().min(1).exactOptional(),
  }),
  screen: z.string().min(1),
  tree: treeSchema,
  details: z.record(z.string(), variantDetailsSchema),
  asks: z.array(askSchema),
  used: z.strictObject({ variant: z.string(), diffUrl: z.string() }).nullable(),
  suggestions: z.array(suggestionSchema),
  error: z.string().nullable(),
});

const askBase = {
  text: z.string().trim().min(1),
  quickAsk: quickAskSchema.nullable(),
  from: z.string().min(1),
  selection: selectionSchema,
  keep: keepSchema,
};

export const askRequestSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    ...askBase,
    mode: z.literal("explore"),
    count: z.int().min(MIN_EXPLORE).max(MAX_EXPLORE),
  }),
  z.strictObject({ ...askBase, mode: z.literal("refine") }),
]);

export const openRequestSchema = z.strictObject({ screen: z.string().min(1) });
export const variantRequestSchema = z.strictObject({ variant: z.string().min(1) });

export type Snapshot = z.infer<typeof snapshotSchema>;
export type AskRequestBody = z.infer<typeof askRequestSchema>;
export type RegionRecord = z.infer<typeof regionSchema>;
export type SuggestionRecord = z.infer<typeof suggestionSchema>;
