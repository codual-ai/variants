import { type Aspect, ancestors, pick } from "@variance/core";
import type { AppFacts, FactsProvider, ScreenSummary } from "@variance/runner";
import type { AskRequestBody, Snapshot, StartedAsk, SuggestionRecord } from "../api.js";
import { applyVariant } from "./apply-variant.js";
import type { StartRun } from "./ask-run.js";
import { Asking } from "./asking.js";
import type { Previews } from "./previews.js";
import { branchCommit, currentBranch, headCommit, patch } from "./repo.js";
import { canGrowFrom, openScreen, usable } from "./screen-state.js";
import { layoutNoteOf, snapshotOf, unscannedNote } from "./snapshot.js";
import { isRendered, type ScreenState, type Store, type WorkspaceState } from "./store.js";
import { screenSuggestions } from "./suggestions.js";

export interface WorkspaceOptions {
  /** The project's git root, as a real path. */
  repo: string;
  /** Where the project's runs go, outside it. */
  workDir: string;
  /** The project as Variance read it at start. */
  facts: AppFacts;
  /** Reads each run's worktree. */
  factsProvider: FactsProvider;
  store: Store;
  previews: Previews;
  startRun: StartRun;
  project: { name: string; agent: string };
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
  #snapshot: Snapshot;
  #error: string | null = null;
  /** The variant a page shows, by screen, while a page is open; kept for this session only. */
  #viewed: { screen: string; variant: string } | null = null;
  /** How many pages are connected: the page's variant counts until the last one closes. */
  #pages = 0;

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
    if (first === undefined) throw new Error("Variance found no screens here. Run it in your app's folder.");
    const state = await options.store.load();
    const [branch, factsCommit] = await Promise.all([currentBranch(options.repo), headCommit(options.repo)]);
    const screen = screenIn(options.facts, state.screen ?? "") ?? first;
    await openScreen({ ...options, state, screen, branch });
    return new Workspace(options, state, branch, factsCommit);
  }

  snapshot = (): Snapshot => this.#snapshot;

  subscribe = (onChange: () => void): (() => void) => {
    this.#listeners.add(onChange);
    return () => this.#listeners.delete(onChange);
  };

  hasPreview = (file: string): boolean => isRendered(this.state, file);

  open(screenId: string): Promise<void> {
    return this.#act(async () => {
      const screen = screenIn(this.options.facts, screenId);
      if (screen === undefined) throw new Error("That screen isn't in the project.");
      await openScreen({ ...this.options, state: this.state, screen, branch: this.branch });
    });
  }

  ask(body: AskRequestBody): Promise<StartedAsk> {
    return this.#act(() => this.#asking.ask(this.#open().screen, body));
  }

  pick(variantId: string): Promise<void> {
    return this.#act(async () => {
      const { screen, state: screenState } = this.#open();
      screenState.tree.current = pick(this.#asking.treeOf(screen.id), variantId).current;
    });
  }

  /** Records the variant of the open screen a page shows. */
  view(variantId: string) {
    const { screen } = this.#open();
    if (!this.#asking.treeOf(screen.id).variants.some(({ id }) => id === variantId)) {
      throw new Error("That variant isn't in the tree.");
    }
    this.#viewed = { screen: screen.id, variant: variantId };
    this.#changed();
  }

  /** Counts a connected page until the returned function is called; with no page left, none shows a variant. */
  pageOpened(): () => void {
    this.#pages += 1;
    return () => {
      this.#pages -= 1;
      if (this.#pages > 0) return;
      this.#viewed = null;
      this.#changed();
    };
  }

  /** Fixes or frees one aspect on the open screen for the next ask. */
  fix(aspect: Aspect, isFixed: boolean): Promise<void> {
    return this.#act(async () => {
      const { state } = this.#open();
      state.fixed = { ...state.fixed, [aspect]: isFixed };
    });
  }

  use(variantId: string): Promise<void> {
    // One at a time, so a second use sees the first one's files as changed.
    const using = this.#using.then(() => this.#use(variantId));
    this.#using = using.catch(() => undefined);
    return this.#act(() => using);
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
    await Promise.all(this.#acting);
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
    screenState.used = variantId;
  }

  #open(): { screen: ScreenSummary; state: ScreenState } {
    const screen = screenIn(this.options.facts, this.state.screen ?? "");
    const screenState = screen === undefined ? undefined : this.state.screens[screen.id];
    if (screen === undefined || screenState === undefined) throw new Error("No screen is open.");
    return { screen, state: screenState };
  }

  /** Runs an action, saying in the snapshot why it failed if it does, and settles as the action does. */
  #act<T>(action: () => Promise<T>): Promise<T> {
    this.#error = null;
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
    this.#snapshot = this.#build();
    void this.options.store.save(this.#saved()).catch((error: unknown) => {
      console.error(`Variance couldn't save the variants tree: ${messageOf(error)}`);
    });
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
    const viewed =
      this.#viewed?.screen === screen.id
        ? tree.variants.find((variant) => variant.id === this.#viewed?.variant)
        : undefined;
    return snapshotOf({
      project: { ...this.options.project, branch: this.branch },
      screens: this.options.facts.screens(),
      state: this.state,
      screen,
      screenState,
      tree,
      viewing: viewed !== undefined && canGrowFrom(viewed) ? viewed.id : tree.current,
      rejected: this.#asking.rejectedOn(screen.id),
      suggestions,
      layoutNote: layoutNoteOf(this.options.facts, screen.id),
      unscanned: unscannedNote(this.options.facts.skipped),
      error: this.#error,
    });
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const screenIn = (facts: AppFacts, id: string) => facts.screens().find((screen) => screen.id === id);
