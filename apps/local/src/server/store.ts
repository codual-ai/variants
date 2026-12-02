import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_FIXED, keepSchema, leavesRoom, treeSchema, type Variant } from "@codual/variants-core";
import { z } from "zod";
import { namesSchema, regionSchema, savedAskSchema } from "../api.js";
import { PREVIEW_FILE } from "./previews.js";

const STATE_FILE = "workspace.json";
const STOPPED = "Codual stopped before this variant was finished.";

const viewSchema = z.strictObject({
  /** The preview's file name in the previews folder, once rendered, and the renderers' version that drew it. */
  image: z
    .strictObject({
      file: z.string().min(1),
      seconds: z.number().nonnegative(),
      /** Missing on pictures saved before it was kept, which are drawn again. */
      drawnBy: z.number().int().positive().optional(),
    })
    .nullable(),
  regions: z.array(regionSchema),
  /** Seconds from the ask until it was accepted. */
  seconds: z.number().nonnegative().nullable(),
  /** Whether its last preview failed, until it's drawn again. */
  previewFailed: z.boolean().default(false),
  /** Why, as the renderer said it in its first line, sorted only when shown; `null` on states saved before it was kept. */
  previewReason: z.string().nullable().default(null),
});

const screenStateSchema = z.strictObject({
  /** The commit the tree grows from: the user's HEAD at the first ask. */
  rootCommit: z.string().min(1),
  tree: treeSchema,
  asks: z.array(savedAskSchema),
  /** The last ask, when it made nothing, until it's dismissed or another starts; it's not among `asks`. */
  emptyAsk: savedAskSchema.nullable().default(null),
  views: z.record(z.string(), viewSchema),
  used: z.string().min(1).nullable(),
  /** What stays fixed for the next ask; states saved before it was kept take the default, and ones saved with no
   * room to explore get their layout freed. */
  fixed: keepSchema
    .default(DEFAULT_FIXED)
    .transform((keep) => (leavesRoom(keep) ? keep : { ...keep, layout: false })),
  /** Names the person gave variants, shown instead of the agent's; states saved before they were kept have none. */
  names: namesSchema.default({}),
  /** The starred variants; states saved before stars were kept have none. */
  starred: z.array(z.string().min(1)).default([]),
});

const stateSchema = z.strictObject({
  version: z.literal(1),
  screen: z.string().min(1).nullable(),
  screens: z.record(z.string(), screenStateSchema),
});

export type VariantView = z.infer<typeof viewSchema>;
export type ScreenState = z.infer<typeof screenStateSchema>;
export type WorkspaceState = z.infer<typeof stateSchema>;

/**
 * The project's variants trees and asks, kept in one JSON file beside its runs, outside the project. Writes go one at
 * a time, each to a temporary file renamed into place, so a crash leaves the last whole state.
 */
export class Store {
  #writes: Promise<void> = Promise.resolve();

  constructor(readonly dir: string) {}

  /**
   * The saved state, or an empty one the first time. Variants still drafting when Codual stopped are failed, and
   * their asks end when the last variant that finished did. One cut off so with nothing made is its screen's empty ask;
   * ones saved before those were left out are dropped.
   */
  async load(): Promise<WorkspaceState> {
    const text = await readFile(this.#file(), "utf8").catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    });
    if (text === undefined) return { version: 1, screen: null, screens: {} };
    const state = stateSchema.parse(JSON.parse(text));
    for (const screen of Object.values(state.screens)) {
      screen.tree.variants = screen.tree.variants.map((variant) =>
        variant.status.state === "drafting"
          ? { ...variant, status: { state: "failed", reason: STOPPED } }
          : variant,
      );
      const cutOff = screen.asks.find((ask) => ask.seconds === null)?.id;
      screen.asks = screen.asks.map((ask) => {
        if (ask.seconds !== null) return ask;
        const ended = endingOf(ask, screen.tree.variants);
        const seconds = Math.max(0, ...ask.variants.map((id) => screen.views[id]?.seconds ?? 0));
        return { ...ask, seconds, ...(ended !== undefined && { ended }) };
      });
      const empty = dropEmptyAsks(screen).find((ask) => ask.id === cutOff);
      if (empty !== undefined) screen.emptyAsk = empty;
    }
    return state;
  }

  save(state: WorkspaceState): Promise<void> {
    const write = this.#writes.then(async () => {
      const text = JSON.stringify(stateSchema.parse(state));
      await mkdir(this.dir, { recursive: true });
      const temporary = `${this.#file()}.${process.pid}.tmp`;
      await writeFile(temporary, text, { mode: 0o600 });
      await rename(temporary, this.#file());
    });
    this.#writes = write.catch(() => undefined);
    return write;
  }

  /** Settles once every save so far is written. */
  idle(): Promise<void> {
    return this.#writes;
  }

  #file() {
    return path.join(this.dir, STATE_FILE);
  }
}

type SavedAsk = ScreenState["asks"][number];

/**
 * How an ask that is over ended, from its variants: nothing once it made its count; "interrupted" when any was
 * left unsettled (still drafting, or missing) as it stopped; otherwise every one settled and its replacements ran
 * out, "exhausted".
 */
export function endingOf(ask: SavedAsk, variants: readonly Variant[]): SavedAsk["ended"] {
  const states = ask.variants.map((id) => variants.find((variant) => variant.id === id)?.status.state);
  const made = states.filter((state) => state === "accepted").length;
  if (made >= (ask.count ?? made)) return undefined;
  return states.some((state) => state !== "accepted" && state !== "rejected") ? "interrupted" : "exhausted";
}

/** Takes the asks that are over and made nothing out of a screen's asks, and returns them. */
export function dropEmptyAsks(screen: ScreenState): readonly SavedAsk[] {
  const made = new Set(screen.tree.variants.filter(isReady).map((variant) => variant.id));
  const isEmpty = (ask: SavedAsk) => ask.seconds !== null && !ask.variants.some((id) => made.has(id));
  const dropped = screen.asks.filter(isEmpty);
  screen.asks = screen.asks.filter((ask) => !isEmpty(ask));
  return dropped;
}

/** Whether a variant passed its checks, with or without a preview. */
export const isReady = ({ status: { state } }: Variant) => state === "accepted" || state === "built";

/** Whether `file` names a preview the state shows, the only files the server sends from the previews folder. */
export function isRendered(state: WorkspaceState, file: string): boolean {
  return (
    PREVIEW_FILE.test(file) &&
    Object.values(state.screens).some((screen) =>
      Object.values(screen.views).some((view) => view.image?.file === file),
    )
  );
}
