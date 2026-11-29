import { leavesRoom, NO_ROOM, type Tree } from "@codual/variants-core";
import type {
  AppFacts,
  FactsProvider,
  FileChanges,
  RunEvent,
  ScreenSummary,
  VariantPreview,
} from "@codual/variants-runner";
import type { AskRequestBody, StartedAsk } from "../api.js";
import type { AskRun, StartRun } from "./ask-run.js";
import { drawOrder, PreviewQueue } from "./preview-queue.js";
import type { Previews } from "./previews.js";
import { branchCommit, changedFiles, headCommit } from "./repo.js";
import { emptyView, freshScreen, usable } from "./screen-state.js";
import { platformOf, ROOT_ID } from "./snapshot.js";
import { endingOf, type ScreenState, type WorkspaceState } from "./store.js";
import { variantCode } from "./variant-view.js";

const MS_PER_SECOND = 1000;

export interface AskingOptions {
  repo: string;
  /** Where the project's runs go, outside it. */
  workDir: string;
  facts: AppFacts;
  /** The commit `facts` were read at. */
  factsCommit: string;
  factsProvider: FactsProvider;
  previews: Previews;
  startRun: StartRun;
  state: WorkspaceState;
  branch: string;
  /** Called after every change, to publish and save it. */
  changed: () => void;
  /** Called with whatever went wrong in the background. */
  fail: (error: unknown) => void;
}

/** One ask being answered on a screen. */
interface LiveAsk {
  screen: ScreenSummary;
  run: AskRun;
  started: number;
  /** Its variants Codual has turned a draft of down, by id; while still drafting, the agent is fixing them. */
  rejected: Set<string>;
  /** Lets the other screens' background drawing go on once this ask ends. */
  release: () => void;
}

/**
 * The asks being answered: each starts a run, its events update the screen's tree, and each accepted variant is
 * read and rendered. A screen's tree is its saved tree plus the variants of its asks still being answered.
 */
export class Asking {
  readonly #live: LiveAsk[] = [];
  /** Previews being read and rendered, which closing waits for. */
  readonly #showing = new Set<Promise<void>>();
  /** Screen states whose current code is being drawn; a fresh state for the same screen is drawn again. */
  readonly #drawingCurrent = new WeakMap<ScreenState, Promise<void>>();
  /** The project's other screens, drawn ahead so each shows at once when it opens. */
  readonly #ahead = new PreviewQueue((screenId) => this.#drawAhead(screenId));

  constructor(private readonly options: AskingOptions) {}

  /** The variants of the screen's live asks that Codual has turned a draft of down. */
  rejectedOn(screenId: string): ReadonlySet<string> {
    return new Set(
      this.#live.filter((ask) => ask.screen.id === screenId).flatMap((ask) => [...ask.rejected]),
    );
  }

  treeOf(screenId: string): Tree {
    const saved = this.#screenState(screenId).tree;
    const live = this.#live.filter((ask) => ask.screen.id === screenId).flatMap((ask) => ask.run.variants);
    return { ...saved, variants: [...saved.variants, ...live] };
  }

  /** Starts the ask's run and returns the ask's id and its variants' ids. */
  async ask(screen: ScreenSummary, body: AskRequestBody): Promise<StartedAsk> {
    const screens = body.selection.kind === "flow" ? body.selection.screens : [body.selection.screen];
    if (screens.some((id) => id !== screen.id)) throw new Error("Ask about the screen that's open.");
    if (!leavesRoom(body.keep)) throw new Error(NO_ROOM);
    const screenState = await this.#current(screen, body.from);
    const tree = this.treeOf(screen.id);
    const from = tree.variants.find((variant) => variant.id === body.from);
    if (from === undefined) throw new Error("That variant is gone. Reload the page.");
    const { repo, workDir, factsProvider } = this.options;
    const baseCommit =
      from.parent === null ? screenState.rootCommit : await branchCommit(repo, usable(tree, from.id).branch);
    const { text, mode, quickAsk, selection, keep, references } = body;
    const count = mode === "explore" ? body.count : 1;
    const platform = platformOf(screen);
    const request = {
      repo,
      baseCommit,
      workDir,
      platform,
      selection,
      ask: text,
      keep,
      mode,
      count,
      references,
    };
    // Started now, so the agent's first preview doesn't wait for the simulator to boot.
    void this.options.previews.ready(platform);
    const preview = (drafted: FileChanges) => this.#preview(screen, baseCommit, drafted);
    const run = await this.options.startRun(request, {
      tree,
      parent: from.id,
      facts: factsProvider,
      preview,
    });
    screenState.fixed = keep;
    const variants = run.variants.map((variant) => variant.id);
    for (const id of variants) screenState.views[id] = emptyView();
    screenState.asks.push({
      id: run.id,
      text,
      mode,
      quickAsk,
      from: from.id,
      selection: run.selection,
      keep,
      variants,
      count,
      seconds: null,
    });
    const live: LiveAsk = {
      screen,
      run,
      started: Date.now(),
      rejected: new Set(),
      release: this.#ahead.hold(),
    };
    this.#live.push(live);
    run.subscribe((event) => this.#onEvent(live, event));
    void run.done.then(() => this.#finish(live));
    this.showCurrent(screen);
    return { id: run.id, variants };
  }

  /** Stops every agent still drafting and removes the runs' worktrees, then waits for the previews under way. */
  async close() {
    await this.#ahead.close();
    await Promise.all(this.#live.map(({ run }) => run.close()));
    await Promise.all(this.#showing);
  }

  /**
   * The screen's state to grow from. An ask from the original after the screen's code changed in the branch (a
   * used variant committed, say) starts the screen's tree again from the branch, unless an ask is still going.
   */
  async #current(screen: ScreenSummary, from: string): Promise<ScreenState> {
    const screenState = this.#screenState(screen.id);
    if (from !== ROOT_ID || this.#live.some((ask) => ask.screen.id === screen.id)) return screenState;
    const { repo, facts, state, branch } = this.options;
    const head = await headCommit(repo);
    const files = facts.filesFor({ kind: "screen", screen: screen.id }).map((file) => file.file);
    if ((await changedFiles(repo, screenState.rootCommit, head, files)).length === 0) return screenState;
    const fresh = await freshScreen(facts, repo, screen, branch);
    state.screens[screen.id] = fresh;
    return fresh;
  }

  #onEvent({ screen, run, started, rejected }: LiveAsk, event: RunEvent) {
    const id = `${run.id}/${event.variant}`;
    if (event.type === "rejected") rejected.add(id);
    if (event.type === "replacing") {
      const screenState = this.#screenState(screen.id);
      screenState.asks.find((ask) => ask.id === run.id)?.variants.push(id);
      screenState.views[id] = emptyView();
    }
    if (event.type === "accepted") {
      const view = this.#screenState(screen.id).views[id];
      if (view !== undefined) view.seconds = secondsSince(started);
      this.#show(screen, id, () =>
        branchCommit(this.options.repo, usable(this.treeOf(screen.id), id).branch),
      );
    }
    this.options.changed();
  }

  async #finish(live: LiveAsk) {
    const screenState = this.#screenState(live.screen.id);
    const ask = screenState.asks.find((each) => each.id === live.run.id);
    if (ask !== undefined) {
      ask.seconds = secondsSince(live.started);
      const ended = endingOf(ask, live.run.variants);
      if (ended !== undefined) ask.ended = ended;
    }
    screenState.tree = {
      ...screenState.tree,
      variants: [...screenState.tree.variants, ...live.run.variants],
    };
    this.#live.splice(this.#live.indexOf(live), 1);
    live.release();
    this.options.changed();
    await live.run.close().catch(this.options.fail);
  }

  /**
   * Draws the screen's current code, so the phone shows it as soon as the screen opens, then lines up the
   * project's other screens behind it. What waited for the screen before is dropped, so none of it goes first.
   */
  showCurrent(screen: ScreenSummary) {
    this.#ahead.lineUp([]);
    void this.#drawCurrent(screen).then(() => {
      if (this.options.state.screen === screen.id) this.#ahead.lineUp(drawOrder(this.options.facts, screen));
    });
  }

  #drawCurrent(screen: ScreenSummary): Promise<void> {
    const screenState = this.#screenState(screen.id);
    const drawing = this.#drawingCurrent.get(screenState);
    if (drawing !== undefined) return drawing;
    const showing = this.#show(screen, ROOT_ID, async () => screenState.rootCommit).finally(() =>
      this.#drawingCurrent.delete(screenState),
    );
    this.#drawingCurrent.set(screenState, showing);
    return showing;
  }

  /** Draws a screen's current code into the previews alone; opening it then finds the picture kept. */
  async #drawAhead(screenId: string): Promise<void> {
    const { repo, facts, factsCommit, previews, state } = this.options;
    const screen = facts.screens().find((each) => each.id === screenId);
    const screenState = state.screens[screenId];
    if (screen === undefined) return;
    const commit = screenState?.rootCommit ?? factsCommit;
    const { job } = await variantCode({ repo, facts, screen, factsCommit, commit });
    await previews.render(job);
  }

  /** Reads the variant's parts and renders its preview in the background; a preview that fails says why. */
  #show(screen: ScreenSummary, variantId: string, commitOf: () => Promise<string>): Promise<void> {
    const { repo, facts, previews } = this.options;
    const screenState = this.#screenState(screen.id);
    const showing = (async () => {
      const commit = await commitOf();
      const code = await variantCode({ repo, facts, screen, factsCommit: this.options.factsCommit, commit });
      const view = screenState.views[variantId] ?? emptyView();
      screenState.views[variantId] = view;
      view.regions = code.regions;
      this.options.changed();
      const preview = await previews.render(code.job);
      if (!preview.ok) throw new Error(`Codual couldn't make a preview: ${preview.error}`);
      // The same picture again keeps the time it first took to draw.
      if (view.image?.file !== preview.file) view.image = { file: preview.file, seconds: preview.seconds };
      this.options.changed();
    })().catch(this.options.fail);
    this.#showing.add(showing);
    void showing.finally(() => this.#showing.delete(showing));
    return showing;
  }

  /** A variant drawn from its files before it is accepted, for its agent to review; undefined with no renderer. */
  async #preview(
    screen: ScreenSummary,
    commit: string,
    drafted: FileChanges,
  ): Promise<VariantPreview | undefined> {
    const { repo, facts, factsCommit, previews } = this.options;
    const { job } = await variantCode({ repo, facts, screen, factsCommit, commit, drafted });
    if (!(await previews.ready(job.platform))) return undefined;
    const preview = await previews.render(job);
    return preview.ok ? { png: await previews.picture(preview.file) } : { error: preview.error };
  }

  #screenState(screenId: string): ScreenState {
    const screenState = this.options.state.screens[screenId];
    if (screenState === undefined) throw new Error("That screen isn't open.");
    return screenState;
  }
}

const secondsSince = (started: number) => Math.round((Date.now() - started) / MS_PER_SECOND);
