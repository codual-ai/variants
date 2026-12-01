import { type Aspect, ancestors, type Find, leavesRoom, NO_ROOM, pick } from "@codual/variants-core";
import type { AppFacts, FactsProvider, MoreFinds, ScreenSummary } from "@codual/variants-runner";
import type { AskRequestBody, Snapshot, StartedAsk, SuggestionRecord } from "../api.js";
import { applyVariant, undoVariant } from "./apply-variant.js";
import type { StartRun } from "./ask-run.js";
import { Asking } from "./asking.js";
import type { PreviewTries } from "./preview-retries.js";
import type { Previews } from "./previews.js";
import { branchCommit, currentBranch, headCommit, patch } from "./repo.js";
import type { SavedReferences } from "./saved-references.js";
import { canGrowFrom, openScreen, usable } from "./screen-state.js";
import { layoutNoteOf, snapshotOf, unscannedNote } from "./snapshot.js";
import { isRendered, type ScreenState, type Store, type WorkspaceState } from "./store.js";
import { screenSuggestions } from "./suggestions.js";

export interface WorkspaceOptions {
  /** The project's git root, as a real path. */
  repo: string;
  /** Where the project's runs go, outside it. */
  workDir: string;
  /** The project as Codual read it at start. */
  facts: AppFacts;
  /** Reads each run's worktree. */
  factsProvider: FactsProvider;
  store: Store;
  previews: Previews;
  /** Where each ask's references are kept, for Retry and Edit. */
  references: SavedReferences;
  startRun: StartRun;
  /** Asks the user's coding agent to search the web for examples to borrow style from; absent when it can't. */
  findInspiration?: (query: string, signal: AbortSignal, more?: MoreFinds) => Promise<Find[]>;
  project: { name: string; agent: string };
  /** How previews are tried; `RETRY_DELAYS_MS` and `PREVIEW_BUDGET_MS` by default. */
  previewTries?: PreviewTries;
}

/** The variant used last this session, with the files it wrote, so it can be undone. */
interface LastUse {
  screen: string;
  variant: string;
  commit: string;
  files: readonly string[];
  /** The variant used before it, whose files it replaced, to write back on Undo. */
  replaced?: { variant: string; commit: string; files: readonly string[] };
}

/**
 * The page's data and actions over the project: the open screen, its variants tree and asks, picking and using a
 * variant. Each change publishes a new snapshot and is saved.
 */
export class Workspace {
  readonly #listeners = new Set<() => void>();
  /** Actions still going, which closing waits for. */
  readonly #acting = new Set<Promise<void>>();
  readonly #suggestions = new Map<string, SuggestionRecord[]>();
  readonly #asking: Asking;
  #using: Promise<void> = Promise.resolve();
  #search: AbortController | undefined;
  /** Searches still stopping their agent and removing their folder, which closing waits for. */
  readonly #searches = new Set<Promise<void>>();
  #snapshot: Snapshot;
  #error: string | null = null;
  /** The variant a page shows, by screen, while a page is open; kept for this session only. */
  readonly #pages = new Map<string, PageView>();
  #lastUse: LastUse | undefined;

  private constructor(
    private readonly options: WorkspaceOptions,
    private readonly state: WorkspaceState,
    private readonly branch: string,
    factsCommit: string,
  ) {
    const changed = () => this.#changed();
    const fail = (error: unknown) => this.#fail(error);
    this.#asking = new Asking({ ...options, factsCommit, state, branch, changed, fail });
    this.#snapshot = this.#build();
  }

  /** Loads the saved state and opens the last screen, or the best one. */
  static async create(options: WorkspaceOptions): Promise<Workspace> {
    const [first] = options.facts.screens();
    if (first === undefined) throw new Error("Codual found no screens here. Run it in your app's folder.");
    const state = await options.store.load();
    const [branch, factsCommit] = await Promise.all([currentBranch(options.repo), headCommit(options.repo)]);
    const screen = screenIn(options.facts, state.screen ?? "") ?? first;
    await openScreen({ ...options, state, screen, branch });
    const workspace = new Workspace(options, state, branch, factsCommit);
    workspace.#asking.showCurrent(screen);
    workspace.#asking.redrawMissing(screen);
    return workspace;
  }

  snapshot = (): Snapshot => this.#snapshot;

  subscribe = (onChange: () => void): (() => void) => {
    this.#listeners.add(onChange);
    return () => this.#listeners.delete(onChange);
  };

  hasPreview = (file: string): boolean => isRendered(this.state, file);

  /** An image an ask was sent with, by its saved file's name; undefined when there's none by that name. */
  savedReference = (file: string) => this.options.references.read(file);

  open(screenId: string): Promise<void> {
    return this.#act(async () => {
      const screen = screenIn(this.options.facts, screenId);
      if (screen === undefined) throw new Error("That screen isn't in the project.");
      await openScreen({ ...this.options, state: this.state, screen, branch: this.branch });
      this.#asking.showCurrent(screen);
      this.#asking.redrawMissing(screen);
    });
  }

  ask(body: AskRequestBody): Promise<StartedAsk> {
    return this.#act(() => this.#asking.ask(this.#open().screen, body));
  }

  /** Stops an ask on the open screen that is still being answered, keeping the variants ready so far. */
  stop(askId: string): Promise<void> {
    return this.#act(() => this.#asking.stop(this.#open().screen.id, askId));
  }

  /**
   * Searches outside the workspace's state, so a failed search tells only its page. One at a time: a new search,
   * or closing, stops the last.
   */
  find(query: string, signal: AbortSignal, more?: MoreFinds): Promise<Find[]> {
    const { findInspiration } = this.options;
    if (findInspiration === undefined) return Promise.reject(new Error("Your coding agent can't search."));
    this.#search?.abort();
    const search = new AbortController();
    this.#search = search;
    const finding = findInspiration(query, AbortSignal.any([signal, search.signal]), more);
    const settled = finding.then(
      () => undefined,
      () => undefined,
    );
    this.#searches.add(settled);
    void settled.finally(() => this.#searches.delete(settled));
    return finding;
  }

  pick(variantId: string): Promise<void> {
    return this.#act(async () => {
      const { screen, state: screenState } = this.#open();
      screenState.tree.current = pick(this.#asking.treeOf(screen.id), variantId).current;
    });
  }

  /** Draws a variant of the open screen again: after its preview failed, or afresh. */
  retryPreview(variantId: string): Promise<void> {
    const { screen } = this.#open();
    return this.#asking.retryPreview(screen, variantId);
  }

  /**
   * Records the variant a connected page shows on `screenId`, as its latest report. A report about a screen that
   * isn't open any more is out of date, so it's ignored.
   */
  view(pageId: string, screenId: string, variantId: string) {
    const page = this.#pages.get(pageId);
    if (page === undefined) throw new Error("This page lost its connection. Reload it.");
    const { screen } = this.#open();
    if (screenId !== screen.id) return;
    if (!this.#asking.treeOf(screen.id).variants.some(({ id }) => id === variantId)) {
      throw new Error("That variant is gone. Reload the page.");
    }
    page.viewed = variantId;
    page.screen = screenId;
    // Map order is report order, so the last entry is the page that reported last.
    this.#pages.delete(pageId);
    this.#pages.set(pageId, page);
    this.#publish();
  }

  /** Counts one of a page's event streams until the returned function is called; its last one ends its view. */
  pageOpened(pageId: string): () => void {
    const page = this.#pages.get(pageId) ?? { streams: 0, screen: null, viewed: null };
    page.streams += 1;
    this.#pages.set(pageId, page);
    return () => {
      page.streams -= 1;
      if (page.streams > 0) return;
      this.#pages.delete(pageId);
      this.#publish();
    };
  }

  /** Fixes or frees one aspect on the open screen for the next ask. */
  fix(aspect: Aspect, isFixed: boolean): Promise<void> {
    return this.#act(async () => {
      const { state } = this.#open();
      const fixed = { ...state.fixed, [aspect]: isFixed };
      if (!leavesRoom(fixed)) throw new Error(NO_ROOM);
      state.fixed = fixed;
    });
  }

  /**
   * Gives a variant the person's name, or the agent's own back when it's empty; a refusal tells only the page that
   * asked.
   */
  async rename(screenId: string, variantId: string, name: string): Promise<void> {
    const screenState = this.state.screens[screenId];
    const variant = this.#asking.treeOf(screenId).variants.find(({ id }) => id === variantId);
    if (screenState === undefined || variant === undefined) throw new Error("That variant is gone.");
    if (variant.parent === null) throw new Error("Your current screen keeps its name.");
    const { [variantId]: _replaced, ...others } = screenState.names;
    screenState.names = name === "" ? others : { ...others, [variantId]: name };
    this.#changed();
  }

  use(variantId: string): Promise<void> {
    return this.#serially(() => this.#use(variantId));
  }

  /**
   * Puts back the files the last used variant wrote, as they are in the branch, while none of them changed since.
   */
  undoUse(variantId: string): Promise<void> {
    return this.#serially(() => this.#undoUse(variantId));
  }

  /** Uses and undoes one at a time, so each sees the files the one before wrote. */
  #serially(work: () => Promise<void>): Promise<void> {
    const working = this.#using.then(work);
    this.#using = working.catch(() => undefined);
    return this.#act(() => working);
  }

  /** The patch a variant of the open screen makes to the code its tree grew from. */
  async diff(variantId: string): Promise<string> {
    const { screen, state: screenState } = this.#open();
    const variant = usable(this.#asking.treeOf(screen.id), variantId);
    return patch(
      this.options.repo,
      screenState.rootCommit,
      await branchCommit(this.options.repo, variant.branch),
    );
  }

  /** Stops every agent still drafting, removes the runs' worktrees, then stops the renderer and finishes saving. */
  async close() {
    // An ask still starting adds its run first; closed runs send no more events, so no preview starts after these.
    this.#search?.abort();
    await Promise.all([...this.#acting, ...this.#searches]);
    await this.#asking.close();
    await this.options.previews.stop();
    await this.options.store.idle();
  }

  async #use(variantId: string) {
    const { repo } = this.options;
    const { screen, state: screenState } = this.#open();
    const tree = this.#asking.treeOf(screen.id);
    const commitOf = (id: string) => branchCommit(repo, usable(tree, id).branch);
    const grewThrough = ancestors(tree, variantId).filter((variant) => variant.parent !== null);
    const chain = [
      screenState.rootCommit,
      ...(await Promise.all(grewThrough.map(({ id }) => commitOf(id)))),
    ] as const;
    const earlier = screenState.used === null ? undefined : await commitOf(screenState.used);
    const commit = await commitOf(variantId);
    const result = await applyVariant({ repo, chain, commit, ...(earlier !== undefined && { earlier }) });
    if (!result.ok) throw new Error(result.reason);
    const replaced =
      screenState.used !== null && earlier !== undefined && result.replaced.length > 0
        ? { variant: screenState.used, commit: earlier, files: result.replaced }
        : undefined;
    screenState.used = variantId;
    this.#lastUse = {
      screen: screen.id,
      variant: variantId,
      commit,
      files: result.files,
      ...(replaced && { replaced }),
    };
  }

  async #undoUse(variantId: string) {
    const { screen, state: screenState } = this.#open();
    const last = this.#lastUse;
    if (last === undefined || last.screen !== screen.id || last.variant !== variantId) {
      throw new Error("Codual can only undo the variant you used last. Undo it in your editor.");
    }
    const { replaced } = last;
    const result = await undoVariant({
      repo: this.options.repo,
      commit: last.commit,
      files: last.files,
      ...(replaced && { replaced }),
    });
    if (!result.ok) throw new Error(result.reason);
    // Undoing a use that replaced another puts that one back in the code, and it can be undone in turn.
    screenState.used = replaced?.variant ?? null;
    this.#lastUse = replaced && { screen: screen.id, ...replaced };
  }

  #open(): { screen: ScreenSummary; state: ScreenState } {
    const screen = screenIn(this.options.facts, this.state.screen ?? "");
    const screenState = screen === undefined ? undefined : this.state.screens[screen.id];
    if (screen === undefined || screenState === undefined) throw new Error("Open a screen first.");
    return { screen, state: screenState };
  }

  /** Runs an action, saying in the snapshot why it failed if it does, and settles as the action does. */
  #act<T>(action: () => Promise<T>): Promise<T> {
    // Pages see the last error cleared before this action's own outcome, so the same refusal twice reads as new.
    if (this.#error !== null) {
      this.#error = null;
      this.#publish();
    }
    const acting = action().then(
      (result) => {
        this.#changed();
        return result;
      },
      (error: unknown) => {
        this.#fail(error);
        throw error;
      },
    );
    const settled = acting.then(
      () => undefined,
      () => undefined,
    );
    this.#acting.add(settled);
    void settled.finally(() => this.#acting.delete(settled));
    return acting;
  }

  #fail(error: unknown) {
    this.#error = messageOf(error);
    this.#changed();
  }

  #changed() {
    void this.options.store.save(this.#saved()).catch((error: unknown) => {
      console.error(`Codual couldn't save the variants tree: ${messageOf(error)}`);
    });
    this.#publish();
  }

  // What pages show isn't saved, so a page reporting or leaving, even after close, writes nothing.
  #publish() {
    this.#snapshot = this.#build();
    for (const listener of this.#listeners) listener();
  }

  /** The state with each tree as the page sees it, so variants still drafting are saved too. */
  #saved(): WorkspaceState {
    const screens = Object.entries(this.state.screens).map(([id, screenState]) => [
      id,
      { ...screenState, tree: this.#asking.treeOf(id) },
    ]);
    return { ...this.state, screens: Object.fromEntries(screens) };
  }

  #build(): Snapshot {
    const { screen, state: screenState } = this.#open();
    const suggestions = this.#suggestions.get(screen.id) ?? screenSuggestions(this.options.facts, screen);
    this.#suggestions.set(screen.id, suggestions);
    const tree = this.#asking.treeOf(screen.id);
    const reported = [...this.#pages.values()].findLast((page) => page.screen === screen.id)?.viewed;
    const viewed = tree.variants.find((variant) => variant.id === reported);
    return snapshotOf({
      project: {
        ...this.options.project,
        branch: this.branch,
        canFind: this.options.findInspiration !== undefined,
      },
      screens: this.options.facts.screens(),
      state: this.state,
      screen,
      screenState,
      tree,
      viewing: viewed !== undefined && canGrowFrom(viewed) ? viewed.id : tree.current,
      rejected: this.#asking.rejectedOn(screen.id),
      livePreview: (variantId) => this.#asking.previewPhase(screen, variantId),
      lastUse:
        this.#lastUse?.screen === screen.id && this.#lastUse.variant === screenState.used
          ? { files: this.#lastUse.files.length, replaced: this.#lastUse.replaced?.variant }
          : undefined,
      suggestions,
      layoutNote: layoutNoteOf(this.options.facts, screen.id),
      unscanned: unscannedNote(this.options.facts.skipped),
      error: this.#error,
    });
  }
}

/** One connected page: its open event streams, and the variant it last said it shows. */
interface PageView {
  streams: number;
  screen: string | null;
  viewed: string | null;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const screenIn = (facts: AppFacts, id: string) => facts.screens().find((screen) => screen.id === id);
