import { existsSync } from "node:fs";
import path from "node:path";
import { leavesRoom, NO_ROOM, type Tree, type Variant } from "@codual/variants-core";
import type {
  AppFacts,
  FactsProvider,
  FileChanges,
  RunEvent,
  ScreenSummary,
  VariantPreview,
} from "@codual/variants-runner";
import { type AskRequestBody, askKind, type PreviewPhase, type StartedAsk, type WordedAsk } from "../api.js";
import type { AskRun, StartRun } from "./ask-run.js";
import { AutoRetries } from "./auto-retries.js";
import { placedRegions } from "./placed-regions.js";
import { OUT_OF_TIME, withinBudget } from "./preview-budget.js";
import { classifyFailure, TOOK_TOO_LONG } from "./preview-failure.js";
import { type LinePlace, PreviewLine } from "./preview-line.js";
import { drawOrder, PreviewQueue } from "./preview-queue.js";
import type { FailedPreview, PreviewTries, SimulatorBeforeTry } from "./preview-retries.js";
import { type Previews, RENDER_VERSION } from "./previews.js";
import { NOTHING_TO_REDO, redoOf } from "./redo.js";
import { branchCommit, changedFiles, headCommit } from "./repo.js";
import type { SavedReferences } from "./saved-references.js";
import { emptyView, freshScreen, usable } from "./screen-state.js";
import { platformOf, ROOT_ID } from "./snapshot.js";
import { dropEmptyAsks, endingOf, type ScreenState, type VariantView, type WorkspaceState } from "./store.js";
import { variantCode } from "./variant-view.js";

const MS_PER_SECOND = 1000;
const MAX_REASON_LENGTH = 160;
export const ONE_ASK_AT_A_TIME =
  "An ask is already running on this screen. Stop it or wait for it to finish.";
const SIMULATOR_HELD = "another Codual window is using it";
const STOPPED_BY_YOU = "You stopped this ask.";

export interface AskingOptions {
  repo: string;
  /** Where the project's runs go, outside it. */
  workDir: string;
  facts: AppFacts;
  /** The commit `facts` were read at. */
  factsCommit: string;
  factsProvider: FactsProvider;
  previews: Previews;
  /** Where each ask's references are kept, for Ask again, Edit and Redo. */
  references: SavedReferences;
  startRun: StartRun;
  state: WorkspaceState;
  branch: string;
  /** Called after every change, to publish and save it. */
  changed: () => void;
  /** Called with whatever went wrong in the background. */
  fail: (error: unknown) => void;
  /** How previews are tried; `PREVIEW_BUDGET_MS` and `RETRY_WAIT_MS` by default. */
  previewTries?: PreviewTries;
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
  /** Whether the user stopped it, after which its run's events change nothing. */
  isStopped: boolean;
}

/** A failed preview of the open screen, and the design it shows. */
interface FailedDesign extends FailedPreview {
  screen: ScreenSummary;
  variantId: string;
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
  /** The open screens' previews, drawn one at a time before any screen is drawn ahead. */
  readonly #line: PreviewLine;
  /** Screens whose ask is starting and not yet live, so a second ask can't start beside it. */
  readonly #starting = new Set<string>();
  readonly #stopWatching: () => void;
  readonly #autoRetries: AutoRetries<FailedDesign>;
  /** The retry lined up now, and how to take it back out of line while it waits. */
  #retrying: { screen: string; leave: () => void } | undefined;

  constructor(private readonly options: AskingOptions) {
    this.#line = new PreviewLine(
      () => this.#ahead.hold(),
      () => options.changed(),
    );
    this.#stopWatching = options.previews.onChange(() => options.changed());
    this.#autoRetries = new AutoRetries(
      {
        failedPreviews: () => this.#failedDesigns(),
        redraw: (design, simulator) => this.#redraw(design, simulator),
        fail: options.fail,
      },
      options.previewTries?.retryWaitMs,
    );
  }

  /** Whether an ask is starting or still being answered on the screen. */
  isAsking(screenId: string): boolean {
    const isOn = (ask: LiveAsk) => ask.screen.id === screenId;
    return this.#starting.has(screenId) || this.#live.some(isOn);
  }

  /** Where a variant's preview is right now: waiting, drawing or held up; undefined when nothing is drawing it. */
  previewPhase(screen: ScreenSummary, variantId: string): PreviewPhase | undefined {
    const key = this.#keyOf(screen.id, variantId);
    const position = this.#line.position(key);
    if (position !== undefined) return { phase: "waiting", position };
    const startedAt = this.#line.startedAt(key);
    if (startedAt === undefined) return undefined;
    if (this.options.previews.isBlocked(platformOf(screen)))
      return { phase: "blocked", reason: SIMULATOR_HELD };
    return { phase: "drawing", startedAt };
  }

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
    if (body.mode !== "redo") checkAsk(screen, body);
    if (this.isAsking(screen.id)) throw new Error(ONE_ASK_AT_A_TIME);
    this.#starting.add(screen.id);
    try {
      return await this.#start(screen, body.mode === "redo" ? await this.#redo(screen, body.from) : body);
    } finally {
      this.#starting.delete(screen.id);
    }
  }

  #redo(screen: ScreenSummary, from: string) {
    if (from === ROOT_ID) throw new Error(NOTHING_TO_REDO);
    return redoOf(screen.id, from, this.#screenState(screen.id), this.options.references);
  }

  async #start(
    screen: ScreenSummary,
    body: WordedAsk | Awaited<ReturnType<typeof redoOf>>,
  ): Promise<StartedAsk> {
    const screenState = await this.#current(screen, body.from);
    const tree = this.treeOf(screen.id);
    const from = tree.variants.find((variant) => variant.id === body.from);
    if (from === undefined) throw new Error("That variant is gone. Reload the page.");
    const { repo, workDir, factsProvider } = this.options;
    const baseCommit =
      from.parent === null ? screenState.rootCommit : await branchCommit(repo, usable(tree, from.id).branch);
    const { text, mode, quickAsk, selection, keep, keepOnce, references } = body;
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
      mode: askKind(body),
      count,
      references,
    };
    const saved = await this.options.references.save(references ?? []);
    // Started now, so the agent's first preview doesn't wait for the simulator to boot.
    void this.options.previews.ready(platform);
    const preview = (drafted: FileChanges) => this.#preview(screen, baseCommit, drafted);
    const run = await this.options.startRun(request, {
      tree,
      parent: from.id,
      facts: factsProvider,
      preview,
    });
    // A quick or starter ask's preset, or an Ask again's, is for that ask alone; Fixed stays as the user set it.
    if (quickAsk === null && keepOnce === undefined) screenState.fixed = keep;
    const variants = run.variants.map((variant) => variant.id);
    for (const id of variants) screenState.views[id] = emptyView();
    screenState.emptyAsk = null;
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
      startedAt: Date.now(),
      references: saved,
    });
    const live: LiveAsk = {
      screen,
      run,
      started: Date.now(),
      rejected: new Set(),
      release: this.#ahead.hold(),
      isStopped: false,
    };
    this.#live.push(live);
    run.subscribe((event) => this.#onEvent(live, event));
    void run.done.then(() => this.#finish(live));
    this.showCurrent(screen);
    return { id: run.id, variants };
  }

  /**
   * Stops an ask still being answered: its agent stops, the variants ready so far stay, and the rest are left out. It
   * runs until its agent has stopped, so its screen takes no new ask beside it.
   */
  async stop(screenId: string, askId: string): Promise<void> {
    const live = this.#live.find((ask) => ask.run.id === askId && ask.screen.id === screenId);
    if (live === undefined || live.isStopped) throw new Error("That ask isn't running any more.");
    live.isStopped = true;
    const variants = live.run.variants.map(leftUnfinished);
    await live.run.close().catch(this.options.fail);
    this.#end(live, variants);
  }

  /** Stops every agent still drafting and removes the runs' worktrees, then waits for the previews under way. */
  async close() {
    this.#autoRetries.close();
    this.#stopWatching();
    await this.#line.close();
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

  #onEvent({ screen, run, started, rejected, isStopped }: LiveAsk, event: RunEvent) {
    if (isStopped) return;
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
      void this.#showVariant(screen, id);
    }
    this.options.changed();
  }

  /** Ends an ask whose agent is done; a stopped one ends as its agent has stopped. */
  async #finish(live: LiveAsk) {
    if (live.isStopped) return;
    this.#end(live, live.run.variants);
    await live.run.close().catch(this.options.fail);
  }

  /** Ends an ask with the variants it has: one that made none is no round, and is kept as the screen's empty ask. */
  #end(live: LiveAsk, variants: readonly Variant[]) {
    const index = this.#live.indexOf(live);
    if (index === -1) return;
    this.#live.splice(index, 1);
    const screenState = this.#screenState(live.screen.id);
    const ask = screenState.asks.find((each) => each.id === live.run.id);
    if (ask !== undefined) {
      ask.seconds = secondsSince(live.started);
      const ended = live.isStopped ? stoppedEnding(ask, variants) : endingOf(ask, variants);
      if (ended !== undefined) ask.ended = ended;
    }
    screenState.tree = { ...screenState.tree, variants: [...screenState.tree.variants, ...variants] };
    screenState.emptyAsk = dropEmptyAsks(screenState).at(-1) ?? null;
    live.release();
    this.options.changed();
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
    const showing = this.#show(screen, ROOT_ID, async () => screenState.rootCommit, "front").finally(() =>
      this.#drawingCurrent.delete(screenState),
    );
    this.#drawingCurrent.set(screenState, showing);
    return showing;
  }

  /**
   * Draws again every ready variant of the screen with no picture to show (one cut off when Codual stopped, say),
   * newest round first, then retries a failed preview the simulator may have caused, as `AutoRetries` decides. A
   * retry still waiting for another screen is dropped.
   */
  redrawMissing(screen: ScreenSummary) {
    if (this.#retrying !== undefined && this.#retrying.screen !== screen.id) this.#retrying.leave();
    const screenState = this.#screenState(screen.id);
    const missing = this.treeOf(screen.id)
      .variants.filter((variant) => variant.parent !== null && variant.status.state === "accepted")
      .filter((variant) => this.#needsPicture(screenState.views[variant.id]))
      .reverse();
    for (const variant of missing) this.#showVariant(screen, variant.id);
    this.#autoRetries.retryNext();
  }

  /** Whether the view has no picture, or one an older version of the renderers drew. */
  #needsPicture(view: VariantView | undefined): boolean {
    if (view === undefined || view.previewFailed) return false;
    if (view.image === null || view.image.drawnBy !== RENDER_VERSION) return true;
    return !existsSync(path.join(this.options.previews.dir, view.image.file));
  }

  #showVariant(screen: ScreenSummary, variantId: string, place: LinePlace = "back"): Promise<void> {
    return this.#show(screen, variantId, this.#commitOf(screen, variantId), place);
  }

  /** Where a design's code is: the screen's root commit for its current code, else its variant's branch. */
  #commitOf(screen: ScreenSummary, variantId: string): () => Promise<string> {
    if (variantId === ROOT_ID) return async () => this.#screenState(screen.id).rootCommit;
    return () => branchCommit(this.options.repo, usable(this.treeOf(screen.id), variantId).branch);
  }

  /** Whether the design's failed preview has had every automatic try, so only Load again draws it. */
  isOutOfTries(screenId: string, variantId: string): boolean {
    return this.#autoRetries.isOutOfTries(this.#keyOf(screenId, variantId));
  }

  /** Load again: draws a failed preview once more, with a fresh set of automatic tries. */
  retryPreview(screen: ScreenSummary, variantId: string) {
    if (variantId !== ROOT_ID) usable(this.treeOf(screen.id), variantId);
    if (this.#screenState(screen.id).views[variantId]?.previewFailed !== true) return;
    this.#autoRetries.forget(this.#keyOf(screen.id, variantId));
    void this.#show(screen, variantId, this.#commitOf(screen, variantId));
  }

  /** The open screen's failed previews, newest first: its ready variants', then its current code's. */
  #failedDesigns(): FailedDesign[] {
    const { facts, state } = this.options;
    const screen = facts.screens().find((each) => each.id === state.screen);
    const views = screen === undefined ? undefined : state.screens[screen.id]?.views;
    if (screen === undefined || views === undefined) return [];
    return this.treeOf(screen.id)
      .variants.filter((variant) => variant.parent === null || variant.status.state === "accepted")
      .flatMap(({ id }) => {
        const view = views[id];
        if (view?.previewFailed !== true) return [];
        const failure = classifyFailure(view.previewReason ?? "").kind;
        return [{ key: this.#keyOf(screen.id, id), failure, screen, variantId: id }];
      })
      .reverse();
  }

  /**
   * Draws a failed preview again, behind every other, counting the try and restarting Codual's simulator first (if
   * `simulator` says so) when its turn comes; taken out of line before that, it stays failed as it was.
   */
  async #redraw({ key, screen, variantId }: FailedDesign, simulator: SimulatorBeforeTry): Promise<void> {
    const screenState = this.#screenState(screen.id);
    const reason = screenState.views[variantId]?.previewReason ?? null;
    const commitOf = this.#commitOf(screen, variantId);
    const restartingFirst = async () => {
      this.#autoRetries.noteTry(key);
      if (simulator === "restarted") await this.options.previews.restart(platformOf(screen));
      return commitOf();
    };
    const drawing = this.#show(screen, variantId, restartingFirst, "last");
    // Failed again before it leaves the line, so no snapshot shows it with neither a picture nor a reason.
    const leave = () => {
      const view = screenState.views[variantId];
      if (this.#line.position(key) === undefined || view === undefined) return;
      view.previewFailed = true;
      view.previewReason = reason;
      this.#line.drop(key);
    };
    this.#retrying = { screen: screen.id, leave };
    await drawing.finally(() => {
      this.#retrying = undefined;
    });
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

  /** Lines up the variant's preview; it settles once drawn or failed, and never throws. */
  #show(
    screen: ScreenSummary,
    variantId: string,
    commitOf: () => Promise<string>,
    place: LinePlace = "back",
  ): Promise<void> {
    const screenState = this.#screenState(screen.id);
    const view = screenState.views[variantId] ?? emptyView();
    screenState.views[variantId] = view;
    view.previewFailed = false;
    view.previewReason = null;
    const key = this.#keyOf(screen.id, variantId);
    const showing = this.#line.add(key, () => this.#draw(screen, view, variantId, commitOf), place);
    this.#showing.add(showing);
    void showing.finally(() => {
      this.#showing.delete(showing);
      // Once the line has moved on, so a retry of this same preview lines it up again; a simulator failure waits.
      if (view.previewFailed) this.#autoRetries.noteFailure(key);
      this.#autoRetries.retryNext();
    });
    return showing;
  }

  /**
   * Reads the variant's parts and renders its preview, all within the preview's time; whatever goes wrong fails the
   * preview, saying why. The line publishes the result once it moves on.
   */
  async #draw(screen: ScreenSummary, view: VariantView, variantId: string, commitOf: () => Promise<string>) {
    const drawn = await withinBudget(
      (outOfTime) => this.#render(screen, view, variantId, commitOf, outOfTime),
      this.options.previewTries?.budgetMs,
    ).catch((error: unknown) => failPreview(view, error instanceof Error ? error.message : String(error)));
    if (drawn === OUT_OF_TIME) failPreview(view, TOOK_TOO_LONG);
  }

  /** Renders the variant's code into its view, writing nothing once time ran out, and letting its renderer go then. */
  async #render(
    screen: ScreenSummary,
    view: VariantView,
    variantId: string,
    commitOf: () => Promise<string>,
    outOfTime: AbortSignal,
  ) {
    const { repo, facts, previews } = this.options;
    const commit = await commitOf();
    const code = await variantCode({ repo, facts, screen, factsCommit: this.options.factsCommit, commit });
    if (outOfTime.aborted) return;
    // A renderer stuck past the preview's time is stopped, so the next preview starts afresh.
    const giveUp = () => void previews.giveUp(code.job);
    outOfTime.addEventListener("abort", giveUp, { once: true });
    const preview = await previews.render(code.job);
    outOfTime.removeEventListener("abort", giveUp);
    if (outOfTime.aborted) return;
    view.regions = placedRegions(code.parts, preview.ok ? preview.elements : [], variantId);
    if (!preview.ok) {
      failPreview(view, preview.error);
      return;
    }
    // The same picture again keeps the time it first took to draw.
    const seconds = view.image?.file === preview.file ? view.image.seconds : preview.seconds;
    view.image = { file: preview.file, seconds, drawnBy: RENDER_VERSION };
  }

  /** A preview's place in line: its screen, its variant, and the commit the screen's tree grows from. */
  #keyOf(screenId: string, variantId: string): string {
    return [screenId, variantId, this.options.state.screens[screenId]?.rootCommit ?? ""].join("\n");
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

/** A failed preview, with the first line of why, cut short to fit under the phone. */
function failPreview(view: VariantView, error: string) {
  const [line = ""] = error.trim().split("\n");
  view.previewFailed = true;
  view.previewReason =
    line.length > MAX_REASON_LENGTH ? `${line.slice(0, MAX_REASON_LENGTH - 1).trimEnd()}…` : line;
}

/** A variant still drafting when its ask was stopped, which never finishes. */
const leftUnfinished = (variant: Variant): Variant =>
  variant.status.state === "drafting"
    ? { ...variant, status: { state: "failed", reason: STOPPED_BY_YOU } }
    : variant;

/** A stopped ask that made its count before it stopped ended as any other; one short of it was stopped. */
function stoppedEnding(ask: ScreenState["asks"][number], variants: readonly Variant[]) {
  return endingOf(ask, variants) === undefined ? undefined : ("stopped" as const);
}

/** Whether an ask is about the open screen, with something left free to change. */
function checkAsk(screen: ScreenSummary, { selection, keep }: WordedAsk) {
  const screens = selection.kind === "flow" ? selection.screens : [selection.screen];
  if (screens.some((id) => id !== screen.id)) throw new Error("Ask about the screen that's open.");
  if (!leavesRoom(keep)) throw new Error(NO_ROOM);
}
