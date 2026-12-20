import { readFile, stat } from "node:fs/promises";
import {
  type Aspect,
  EXPLORE_COUNT_RULE,
  IMAGE_RULE,
  type Keep,
  keepSchema,
  MAX_EXPLORE,
  MAX_REFERENCE_BYTES,
  MAX_REFERENCES,
  MIN_EXPLORE,
  NOTHING_FIXED,
  type Reference,
  referenceSchema,
  resolveInside,
} from "@codual/variants-core";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  API,
  askKind,
  MAX_QUEUED,
  type Snapshot,
  startedAskSchema,
  type WordedAsk,
  wordedAskSchema,
} from "../api.js";
import { readSessionFile } from "../session-file.js";
import { connectWorkspace, type WorkspaceConnection } from "./workspace-client.js";

const WAIT_MS = 60_000;
const DEFAULT_COUNT = 3;
const TOO_FEW = `${EXPLORE_COUNT_RULE} To make one change to one variant, use refine, with no count.`;
const ASPECTS = keepSchema.keyof().options;
const NOT_RUNNING =
  "No Codual Variants workspace is running for this project. Say “open Codual Variants” first.";
const ASK_TIMED_OUT =
  "Codual didn't say in time whether the ask started. Call variants_status to see whether it did before asking again.";
const NOT_PRIVATE =
  "Codual's session file isn't private to you, so it wasn't used. Stop Codual and say “open Codual Variants” again.";

const askInputSchema = z
  .strictObject({
    screen: z.string().min(1).describe("The screen's id, from variants_status."),
    text: z.string().trim().min(1).describe("What to try, in the user's words."),
    mode: z
      .enum(["explore", "refine"])
      .describe("explore drafts several directions; refine makes one change."),
    count: z
      .int()
      .min(MIN_EXPLORE, TOO_FEW)
      .max(MAX_EXPLORE, EXPLORE_COUNT_RULE)
      .optional()
      .describe(`How many variants to explore, ${MIN_EXPLORE} to ${MAX_EXPLORE} (default ${DEFAULT_COUNT}).`),
    part: z
      .string()
      .min(1)
      .optional()
      .describe("A part's id from variants_status, to change only that part."),
    from: z
      .string()
      .min(1)
      .optional()
      .describe(
        "The variant to start from, by id or name, when the user names one; else the one on the phone in Codual Variants.",
      ),
    fixed: z
      .array(z.enum(ASPECTS))
      .optional()
      .describe(
        "The aspects that must stay as they are, when the user says so; otherwise an explore keeps the " +
          "workspace's Fixed, and a refine fixes nothing. Leave one of layout, look and text free.",
      ),
    references: z
      .array(z.string().min(1))
      .max(MAX_REFERENCES)
      .optional()
      .describe(
        "Images (png, jpg or webp files in the project) or links the user gave to borrow a pattern or feel from.",
      ),
  })
  .refine((input) => input.mode === "explore" || input.count === undefined, {
    error: "count is for explore; refine drafts one variant.",
  });

type AskInput = z.infer<typeof askInputSchema>;

/** Finds the project Claude Code is working in: its root, and its session file. */
export interface ProjectFinder {
  root: () => Promise<string>;
  sessionFile: () => Promise<string>;
}

/**
 * Registers the chat's way into a running workspace: reading what it shows, and asking as the page does. Every
 * ask goes through the workspace's own API, so its checks and the runner's apply as they do to the page's asks.
 */
export function registerChatTools(server: McpServer, project: ProjectFinder, waitMs = WAIT_MS) {
  const withWorkspace = (use: (workspace: WorkspaceConnection) => Promise<unknown>) =>
    answer(async () => {
      const workspace = await connect(await project.sessionFile(), waitMs);
      try {
        return await use(workspace);
      } finally {
        await workspace.close();
      }
    });
  server.registerTool(
    "variants_status",
    {
      description:
        "Whether a Codual Variants workspace is running for this project, and what it shows: the project's screens, the " +
        "open screen with the variant on the phone (asks grow from it), its parts and what's fixed, every variant's " +
        "state, with the kind of ask that made it (madeBy: explore, refine or redo) and from which variant, the asks " +
        "waiting in the queue there (queue; isHeld while they wait for the user to press Start), and the last ask " +
        "there that made nothing (emptyAsk), with why.",
      inputSchema: z.strictObject({}),
    },
    () => withWorkspace(async (workspace) => statusOf(await workspace.next(() => true), workspace.page)),
  );
  server.registerTool(
    "variants_ask",
    {
      description:
        "Asks the running Codual Variants workspace for variants of a screen or one of its parts, as the user would in " +
        "the workspace; they appear there as they're drafted. Codual's checks decide what's accepted. While an ask " +
        `runs or waits on that screen, it joins the queue (up to ${MAX_QUEUED}) and starts once the asks before it ` +
        "are over; after Codual restarts, the queue waits until the user presses Start. Asking about another screen " +
        "than the open one opens it in every workspace window.",
      inputSchema: askInputSchema,
    },
    (input) => withWorkspace(async (workspace) => ask(workspace, input, await project.root())),
  );
}

async function connect(file: string, waitMs: number): Promise<WorkspaceConnection> {
  const lookup = await readSessionFile(file);
  if (!lookup.found) throw new Error(lookup.reason === "missing" ? NOT_RUNNING : NOT_PRIVATE);
  const workspace = await connectWorkspace(lookup.session, waitMs);
  if (workspace === undefined) throw new Error(NOT_RUNNING);
  return workspace;
}

function statusOf(snapshot: Snapshot, page: string) {
  const made = madeBy(snapshot);
  return {
    page,
    project: snapshot.project.name,
    branch: snapshot.project.branch,
    agent: snapshot.project.agent,
    screens: snapshot.project.screens.map(({ id, name, kind }) => ({ id, name, kind })),
    open: {
      screen: snapshot.screen,
      phone: { id: snapshot.tree.current, name: nameOf(snapshot, snapshot.tree.current) },
      parts: partsOf(snapshot, snapshot.tree.current),
      fixed: ASPECTS.filter((aspect) => snapshot.fixed[aspect]),
    },
    variants: snapshot.tree.variants.map(({ id, status }) => ({
      id,
      name: nameOf(snapshot, id),
      ...status,
      ...made.get(id),
    })),
    queue: { asks: snapshot.queue.asks.map(namedAsk), isHeld: snapshot.queue.isHeld },
    emptyAsk: emptyAskOf(snapshot),
    error: snapshot.error,
  };
}

/** The last ask that made nothing: what was asked, and why nothing came. */
function emptyAskOf({ emptyAsk }: Snapshot) {
  return emptyAsk === null ? null : { ...namedAsk(emptyAsk.ask), why: emptyAsk.why };
}

const namedAsk = (ask: Snapshot["asks"][number]) => ({
  ask: ask.id,
  text: ask.text,
  kind: askKind(ask),
  from: ask.from,
});

/** What kind of ask made each variant, and from which; nothing for the screen as it is. */
const madeBy = ({ asks }: Snapshot) =>
  new Map(
    asks.flatMap((ask) => ask.variants.map((id) => [id, { madeBy: askKind(ask), from: ask.from }] as const)),
  );

const nameOf = (snapshot: Snapshot, variant: string) => snapshot.details[variant]?.name ?? variant;

const partsOf = (snapshot: Snapshot, variant: string) =>
  Object.values(snapshot.details[variant]?.screens ?? {})
    .flat()
    .flatMap((screen) =>
      screen.regions.filter((region) => region.inCode).map(({ id, label }) => ({ id, label })),
    );

async function ask(workspace: WorkspaceConnection, input: AskInput, root: string) {
  const opened = await openScreen(workspace, input.screen);
  const from = input.from === undefined ? opened.tree.current : variantNamed(opened, input.from);
  const request = wordedAskSchema.parse({
    ...requestFor(input, opened, from),
    ...(await referencesOf(input, root)),
  });
  const answered = await workspace.post(API.ask, request).catch((error: unknown) => {
    if (!isTimeout(error)) throw error;
    throw new Error(ASK_TIMED_OUT);
  });
  const started = startedAskSchema.parse(answered);
  const which = `"${nameOf(opened, from)}"${input.from === undefined ? ", the one on the phone in Codual Variants" : ""}`;
  const asked =
    request.mode === "refine"
      ? `Asked to refine ${which}.`
      : `Asked for ${request.count} variants of ${which}.`;
  const next =
    started.variants.length === 0
      ? "It's in the queue; variants_status shows it, and whether it waits for the user to press Start."
      : "They appear in the workspace as they're drafted; variants_status shows their progress, and says why if none is made.";
  return { ask: started.id, from, variants: started.variants, note: `${asked} ${next}` };
}

/** The variant with this id, or else the one variant with this name. */
function variantNamed(snapshot: Snapshot, idOrName: string): string {
  if (snapshot.tree.variants.some(({ id }) => id === idOrName)) return idOrName;
  const named = snapshot.tree.variants.filter(({ id }) => nameOf(snapshot, id) === idOrName);
  const [only, ...others] = named;
  if (only !== undefined && others.length === 0) return only.id;
  throw new Error(
    only === undefined
      ? "No variant has that id or name; see variants_status."
      : "Several variants have that name; give its id from variants_status.",
  );
}

/** Opens `screen` as the page does when another screen is open, and returns what it then shows. */
async function openScreen(workspace: WorkspaceConnection, screen: string): Promise<Snapshot> {
  const first = await workspace.next(() => true);
  const known = first.project.screens.find((each) => each.id === screen);
  if (known?.kind !== "screen")
    throw new Error("That isn't one of the project's screens; see variants_status.");
  if (first.screen === screen) return first;
  await workspace.post(API.open, { screen });
  return workspace.next((next) => next.screen === screen);
}

/** The ask the page would send. */
function requestFor(input: AskInput, opened: Snapshot, from: string): WordedAsk {
  const selection =
    input.part === undefined
      ? { kind: "screen" as const, screen: input.screen }
      : { kind: "part" as const, screen: input.screen, part: input.part };
  const base = { text: input.text, quickAsk: null, from, selection, ...locksOf(input, opened) };
  return input.mode === "refine"
    ? { ...base, mode: "refine" }
    : { ...base, mode: "explore", count: input.count ?? DEFAULT_COUNT };
}

/** What the input fixes; else nothing for a refine, for that ask alone, and the screen's Fixed for an explore. */
function locksOf({ fixed, mode }: AskInput, opened: Snapshot): Pick<WordedAsk, "keep" | "keepOnce"> {
  if (fixed !== undefined) return { keep: keepOf(fixed) };
  return mode === "refine" ? { keep: NOTHING_FIXED, keepOnce: true } : { keep: opened.fixed };
}

async function referencesOf({ references }: AskInput, root: string) {
  if (references === undefined) return {};
  return { references: await Promise.all(references.map((source) => referenceAt(source, root))) };
}

/** A link, or an image file inside the project: a regular file, small enough, read only after both checks. */
async function referenceAt(source: string, root: string): Promise<Reference> {
  const link = referenceSchema.safeParse({ kind: "link", url: source });
  if (link.success) return link.data;
  const file = resolveInside(root, source);
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_REFERENCE_BYTES) throw new Error(IMAGE_RULE);
  return { kind: "image", data: (await readFile(file)).toString("base64") };
}

function keepOf(fixed: readonly Aspect[]): Keep {
  const isFixed = (aspect: Aspect) => fixed.includes(aspect);
  return {
    concept: isFixed("concept"),
    layout: isFixed("layout"),
    look: isFixed("look"),
    text: isFixed("text"),
    journey: isFixed("journey"),
  };
}

async function answer(call: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return { content: [{ type: "text", text: JSON.stringify(await call(), null, 2) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: messageOf(error) }] };
  }
}

const isTimeout = (error: unknown) => error instanceof Error && error.name === "TimeoutError";

function messageOf(error: unknown): string {
  if (isTimeout(error)) return "Codual didn't answer in time.";
  return error instanceof Error ? error.message : String(error);
}
