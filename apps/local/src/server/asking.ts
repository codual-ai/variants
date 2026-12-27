import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { redacted } from "@codual/replay/crash";
import {
  leavesRoom,
  NO_ROOM,
  QUEUE_FULL,
  type Reference,
  type Tree,
  type Variant,
} from "@codual/variants-core";
import {
  type AppFacts,
  type FactsProvider,
  type FileChanges,
  MAX_ERROR_LENGTH,
  type RunEvent,
  type RunRequest,
  type ScreenSummary,
  type VariantPreview,
} from "@codual/variants-runner";
import {
  type AskRequestBody,
  askKind,
  MAX_QUEUED,
  type PreviewPhase,
  type PreviewStep,
  type PreviewStepName,
  type SavedReference,
  type StartedAsk,
  type WordedAsk,
} from "../api.js";
import { AppChanges } from "./app-changes.js";
import { FROM_ARCHIVED, isArchivedDesign } from "./archive.js";
import type { AskRun, StartRun } from "./ask-run.js";
import { AutoRetries } from "./auto-retries.js";
import { messageOf } from "./message-of.js";
import { placedRegions } from "./placed-regions.js";
import { OUT_OF_TIME, withinBudget } from "./preview-budget.js";
import { classifyFailure, failureOf, needsSample, TOOK_TOO_LONG } from "./preview-failure.js";
import { type LinePlace, PreviewLine } from "./preview-line.js";
import { drawOrder, PreviewQueue } from "./preview-queue.js";
import type { FailedPreview, PreviewTries, SimulatorBeforeTry } from "./preview-retries.js";
import { type PreviewJob, type Previews, RENDER_VERSION } from "./previews.js";
import { NOTHING_TO_REDO, redoOf } from "./redo.js";
import { branchCommit, changedFiles, headCommit, workingRevision } from "./repo.js";
import { SampleData, type WriteSample } from "./sample-data.js";
import type { SavedReferences } from "./saved-references.js";
import { emptyView, freshScreen, usable } from "./screen-state.js";
import { canFixIt } from "./self-fix.js";
import { SelfFixes } from "./self-fixes.js";
import { platformOf, ROOT_ID } from "./snapshot.js";
import {
  dropEmptyAsks,
  endingOf,
  type QueuedAsk,
  type SavedAsk,
  type ScreenState,
  type VariantView,
  type WorkspaceState,
} from "./store.js";
import { variantCode } from "./variant-view.js";

const MS_PER_SECOND = 1000;
const MAX_REASON_LENGTH = 160;

export { QUEUE_FULL };
export const NOT_QUEUED = "That ask isn't in the queue any more.";
export const STARTING = "That ask is starting, so it can't be taken out.";
export const NOT_FIRST = "Only the first ask in the queue can start.";
export const START_GONE = "The design this ask starts from is gone, so it didn't run.";
export const PICTURES_GONE = "Codual can't find this ask's pictures any more, so it didn't run.";
export const QUEUE_NOT_SAVED = "Codual couldn't save to disk, so the queue waits. Press Start to try again.";
const SIMULATOR_HELD = "another Codual window is using it";
/** The steps that draw one preview; the others get the simulator and the app ready for every preview. */
const ONE_PREVIEWS_STEPS: ReadonlySet<PreviewStepName> = new Set(["preparing", "drawing"]);
const STOPPED_BY_YOU = "You stopped this ask.";
const CANT_FIX = "This design isn't one Fix it can repair now.";
/** A fix keeps the whole design as it is. */
const FIX_KEEP = { concept: true, layout: true, look: true, text: true, journey: true };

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
  /** Asks the user's coding agent for a SwiftUI screen's sample data; absent when it can't. */
  writeSample?: WriteSample;
  state: WorkspaceState;
  branch: string;
  /** Called after every change, to publish and save it. */
  changed: () => void;
  /** Publishes every change so far and settles once it's saved. */
  save: () => Promise<void>;
  /** Called with whatever went wrong in the background. */
  fail: (error: unknown) => void;
  /** How previews are tried; `PREVIEW_BUDGET_MS` and `RETRY_WAIT_MS` by default. */
  previewTries?: PreviewTries;
}

/** An ask as it was sent, with everything it's sent with; a redo's comes from the ask that made its variant. */
type SentAsk = WordedAsk | Awaited<ReturnType<typeof redoOf>>;

/** One preview being drawn: whose, from which commit, and in the app as it was at `appRevision`. */
interface Rendering {
  screen: ScreenSummary;
  view: VariantView;
  variantId: string;
  commitOf: () => Promise<string>;
  appRevision: string | null;
  outOfTime: AbortSignal;
}

/** One ask being answered on a screen. */
interface LiveAsk {
  /** Its run's id, or the id it was given in the queue. */
  id: string;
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
 * The asks being answered, one at a time on each screen, with the screen's queue behind it: each starts a run, its
 * events update the screen's tree, and each accepted variant is read and rendered. A screen's tree is its saved tree
 * plus the variants of its asks still being answered.
 */
export class Asking {
  readonly #live: LiveAsk[] = [];
  /** Previews being read and rendered, which closing waits for. */
  readonly #showing = new Set<Promise<void>>();
  /** Screen states whose current code is being drawn; a fresh state for the same screen is drawn again. */
  readonly #drawingCurrent = new WeakMap<ScreenState, Promise<void>>();
  /** The project's other screens, drawn ahead so each shows at once when it opens. */
  /** The screen whose sample data the agent is writing now, and since when. */
  #writing: { screenId: string; startedAt: number } | undefined;
  readonly #ahead = new PreviewQueue((screenId) => this.#drawAhead(screenId));
  /** The open screens' previews, drawn one at a time before any screen is drawn ahead. */
  readonly #line: PreviewLine;
  /**
   * The last ask sent, or archiving, on each screen, so each is taken in once the one before has started or joined the
   * queue, and none starts from a design archived meanwhile.
   */
  readonly #turns = new Map<string, Promise<unknown>>();
  /** Screens whose next queued ask is starting, until its run has. */
  readonly #starting = new Map<string, Promise<void>>();
  /** Screens whose queue waits for Start: those saved with one when Codual started, or whose start couldn't be saved. */
  readonly #held = new Set<string>();
  /** Each screen's queued ask whose start is being saved: saved as started, still in the queue until that's on disk. */
  readonly #saving = new Map<string, QueuedAsk>();
  #isClosing = false;
  readonly #stopWatching: () => void;
  readonly #autoRetries: AutoRetries<FailedDesign>;
  /** The retry lined up now, and how to take it back out of line while it waits. */
  #retrying: { screen: string; leave: () => void } | undefined;
  readonly #selfFixes: SelfFixes;
  readonly #appChanges: AppChanges;
  readonly #samples: SampleData | undefined;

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
    if (options.writeSample !== undefined)
      this.#samples = new SampleData(
        options.repo,
        path.join(options.workDir, "samples"),
        options.writeSample,
      );
    this.#appChanges = new AppChanges({
      revision: () => this.#revision(),
      onChange: () => this.#redrawInChangedApp(),
    });
    this.#selfFixes = new SelfFixes({
      repo: options.repo,
      branchOf: async ({ screen, variantId }) => ({
        branch: usable(this.treeOf(screen.id), variantId).branch,
        commit: await this.#commitOf(screen.id, variantId)(),
      }),
      startRun: ({ screen, variantId }, error, commit) => this.#startFix(screen, variantId, error, commit),
      redraw: ({ screen, variantId }) => this.#showVariant(screen, variantId),
      changed: options.changed,
      fail: options.fail,
    });
    for (const [id, screenState] of Object.entries(options.state.screens))
      if (screenState.queue.length > 0) this.#held.add(id);
  }

  /** A screen's state as it's saved, its tree with the live variants, and an ask whose start is being saved as started. */
  savedScreen(screenId: string, screenState: ScreenState): ScreenState {
    const saved = { ...screenState, tree: this.treeOf(screenId) };
    const starting = this.#saving.get(screenId);
    if (starting === undefined) return saved;
    const { baseCommit: _baseCommit, ...ask } = starting;
    return { ...saved, queue: saved.queue.filter((each) => each !== starting), asks: [...saved.asks, ask] };
  }

  /** Starts nothing more from any queue, as Codual stops; what waits stays saved. */
  stopStarting() {
    this.#isClosing = true;
  }

  /** Whether the screen's queue waits for Start. */
  isHeld(screenId: string): boolean {
    return this.#held.has(screenId);
  }

  /** Whether an ask is starting or still being answered on the screen. */
  #isRunning(screenId: string): boolean {
    return this.#starting.has(screenId) || this.#live.some((ask) => ask.screen.id === screenId);
  }

  /** Where a variant's preview is right now: waiting, drawing or held up; undefined when nothing is drawing it. */
  previewPhase(screen: ScreenSummary, variantId: string): PreviewPhase | undefined {
    const key = this.#keyOf(screen.id, variantId);
    const position = this.#line.position(key);
    if (position !== undefined) return { phase: "waiting", position, step: this.#waitingStep() };
    const startedAt = this.#line.startedAt(key);
    if (startedAt === undefined) {
      const needsIt = variantId === ROOT_ID && this.#samples?.isNeeded(screen.id) === true;
      return needsIt ? { phase: "writing", step: this.#writingStep(screen.id) } : undefined;
    }
    if (this.options.previews.isBlocked(platformOf(screen)))
      return { phase: "blocked", reason: SIMULATOR_HELD };
    return { phase: "drawing", startedAt, step: this.#drawingStep(screen, startedAt) };
  }

  /** Since when a preview in line waits for the one being drawn. */
  #waitingStep(): PreviewStep | undefined {
    const startedAt = this.#line.drawingSince;
    return startedAt === undefined ? undefined : { name: "waiting", startedAt };
  }

  /** The step the renderer is at; SwiftUI's says each one, so until its first the screen's code is being read. */
  #drawingStep(screen: ScreenSummary, startedAt: number): PreviewStep | undefined {
    const { previews } = this.options;
    const step = previews.step(platformOf(screen));
    if (step !== undefined) {
      const isAnothers = step.startedAt < startedAt && ONE_PREVIEWS_STEPS.has(step.name);
      return isAnothers ? { name: "waiting", startedAt: step.startedAt } : step;
    }
    if (screen.framework !== "swiftui") return undefined;
    return { name: "preparing", startedAt, expectedMs: previews.times.expected("preparing") };
  }

  /** Since when the agent writes sample data, the screen's or another's it waits for, and about how long that takes. */
  #writingStep(screenId: string): PreviewStep | undefined {
    if (this.#writing === undefined) return undefined;
    const { startedAt } = this.#writing;
    const name = this.#writing.screenId === screenId ? "writing" : "waiting";
    return { name, startedAt, expectedMs: this.options.previews.times.expected("writing") };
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

  /**
   * Starts the ask's run, or adds it to the queue while an ask runs or waits on the screen; returns its id and its
   * variants' ids, none while it waits.
   */
  ask(screen: ScreenSummary, body: AskRequestBody): Promise<StartedAsk> {
    return this.inTurn(screen.id, () => this.#take(screen, body));
  }

  /** Runs `work` once the asks sent on the screen before it are taken in, and before any sent after. */
  inTurn<T>(screenId: string, work: () => Promise<T>): Promise<T> {
    const before = this.#turns.get(screenId) ?? Promise.resolve();
    const taken = before.then(work);
    this.#turns.set(
      screenId,
      taken.catch(() => undefined),
    );
    return taken;
  }

  async #take(screen: ScreenSummary, body: AskRequestBody): Promise<StartedAsk> {
    if (body.mode !== "redo") checkAsk(screen, body);
    if (isArchivedDesign(this.#screenState(screen.id), body.from)) throw new Error(FROM_ARCHIVED);
    const sent = body.mode === "redo" ? await this.#redo(screen, body.from) : body;
    const isBusy = this.#isRunning(screen.id) || this.#screenState(screen.id).queue.length > 0;
    return isBusy ? this.#queue(screen, sent) : this.#start(screen, sent);
  }

  #redo(screen: ScreenSummary, from: string) {
    if (from === ROOT_ID) throw new Error(NOTHING_TO_REDO);
    return redoOf(screen.id, from, this.#screenState(screen.id), this.options.references);
  }

  async #start(screen: ScreenSummary, sent: SentAsk): Promise<StartedAsk> {
    const screenState = await this.#current(screen, sent.from);
    const baseCommit = await this.#baseOf(screen.id, sent.from);
    const saved = await this.options.references.save(sent.references ?? []);
    const asked = { ...sent, mode: askKind(sent), count: countOf(sent) };
    const run = await this.#run(screen, baseCommit, asked, sent.references ?? []);
    const ask = savedAsk(run.id, sent, saved);
    takeSent(screenState, sent);
    screenState.asks.push(ask);
    this.#answer(screen, ask, run);
    return { id: ask.id, variants: ask.variants };
  }

  /** Adds an ask to the screen's queue, to run as it is now, from the design it starts from, whatever changes. */
  async #queue(screen: ScreenSummary, sent: SentAsk): Promise<StartedAsk> {
    const screenState = this.#screenState(screen.id);
    if (screenState.queue.length >= MAX_QUEUED) throw new Error(QUEUE_FULL);
    const baseCommit = await this.#baseOf(screen.id, sent.from);
    const saved = await this.options.references.save(sent.references ?? []);
    const ask = { ...savedAsk(`queued-${randomUUID()}`, sent, saved), baseCommit };
    takeSent(screenState, sent);
    screenState.queue.push(ask);
    // The ask before it may have ended while this one was taken in.
    this.#startNext(screen);
    return { id: ask.id, variants: [] };
  }

  /** Starts the screen's next queued ask, unless an ask runs there or its queue waits for Start. */
  #startNext(screen: ScreenSummary) {
    const [next] = this.#screenState(screen.id).queue;
    if (next === undefined || this.#isClosing || this.#held.has(screen.id) || this.#isRunning(screen.id))
      return;
    const starting = this.#startQueued(screen, next)
      .catch(this.options.fail)
      .finally(() => {
        this.#starting.delete(screen.id);
        this.#startNext(screen);
      });
    this.#starting.set(screen.id, starting);
  }

  /**
   * Starts a queued ask as it was sent, from the commit it was sent from. It's saved as started before its run starts,
   * so nothing runs it twice; one that can't start is kept with why as an ask that made nothing, and the next starts.
   */
  async #startQueued(screen: ScreenSummary, queued: QueuedAsk) {
    const screenState = this.#screenState(screen.id);
    this.#saving.set(screen.id, queued);
    try {
      await this.options.save();
    } catch {
      this.#held.add(screen.id);
      throw new Error(QUEUE_NOT_SAVED);
    } finally {
      this.#saving.delete(screen.id);
    }
    // Saved as started meanwhile; saved again in the queue, where it stays, as Codual stops.
    if (this.#isClosing) {
      this.options.changed();
      return;
    }
    const { baseCommit, ...ask } = queued;
    screenState.queue = screenState.queue.filter((each) => each !== queued);
    screenState.asks.push(ask);
    try {
      const shownBase = await this.#baseOf(screen.id, ask.from).catch(() => undefined);
      if (shownBase !== baseCommit) throw new Error(START_GONE);
      const references = await this.options.references.load(ask.references ?? []);
      if (references === undefined) throw new Error(PICTURES_GONE);
      this.#answer(
        screen,
        ask,
        await this.#run(
          screen,
          baseCommit,
          { ...ask, mode: askKind(ask), count: ask.count ?? 1 },
          references,
        ),
      );
    } catch (error) {
      screenState.asks = screenState.asks.filter((each) => each !== ask);
      screenState.emptyAsks.push({ ...ask, seconds: 0, unstarted: messageOf(error) });
    }
    this.options.changed();
  }

  /** Starts a run of the ask from `baseCommit`. */
  #run(
    screen: ScreenSummary,
    baseCommit: string,
    ask: Pick<SavedAsk, "text" | "from" | "selection" | "screenName" | "keep"> & {
      mode: RunRequest["mode"];
      count: number;
    },
    references: readonly Reference[],
  ): Promise<AskRun> {
    const { repo, workDir, factsProvider } = this.options;
    const platform = platformOf(screen);
    const request = {
      repo,
      baseCommit,
      workDir,
      platform,
      selection: ask.selection,
      ...(ask.screenName !== undefined && { screenName: ask.screenName }),
      ask: ask.text,
      keep: ask.keep,
      mode: ask.mode,
      count: ask.count,
      references: [...references],
    };
    // Started now, so the agent's first preview doesn't wait for the simulator to boot.
    void this.options.previews.ready(platform);
    const preview = (drafted: FileChanges) => this.#preview(screen, baseCommit, drafted);
    const tree = this.treeOf(screen.id);
    return this.options.startRun(request, { tree, parent: ask.from, facts: factsProvider, preview });
  }

  /** Follows the run of an ask that just started, until it's over. */
  #answer(screen: ScreenSummary, ask: SavedAsk, run: AskRun) {
    const { views } = this.#screenState(screen.id);
    ask.selection = run.selection;
    ask.variants = run.variants.map((variant) => variant.id);
    for (const id of ask.variants) views[id] = emptyView();
    const live: LiveAsk = {
      id: ask.id,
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
    if (this.options.state.screen === screen.id) this.showCurrent(screen);
  }

  /** The commit an ask from a design starts at; refuses one that's gone or not ready. */
  async #baseOf(screenId: string, from: string): Promise<string> {
    const variant = this.treeOf(screenId).variants.find(({ id }) => id === from);
    if (variant === undefined) throw new Error("That variant is gone. Reload the page.");
    return this.#commitOf(screenId, from)();
  }

  /** Start: starts a queue that waits for it, with its first ask, which must be this one, since each start costs. */
  startQueue(askId: string) {
    const { screen, screenState } = this.#queued(askId);
    if (screenState.queue[0]?.id !== askId) throw new Error(NOT_FIRST);
    this.#held.delete(screen.id);
    this.#startNext(screen);
  }

  /** Takes an ask out of its screen's queue; the queue waits for Start still, while anything is left in it. */
  unqueue(askId: string) {
    const { screen, screenState } = this.#queued(askId);
    if (this.#saving.get(screen.id)?.id === askId) throw new Error(STARTING);
    screenState.queue = screenState.queue.filter(({ id }) => id !== askId);
    if (screenState.queue.length === 0) this.#held.delete(screen.id);
  }

  /** A queued ask's screen, open or not. */
  #queued(askId: string) {
    const { facts, state } = this.options;
    for (const screen of facts.screens()) {
      const screenState = state.screens[screen.id];
      if (screenState?.queue.some(({ id }) => id === askId)) return { screen, screenState };
    }
    throw new Error(NOT_QUEUED);
  }

  /**
   * Stops an ask still being answered: its agent stops, the variants ready so far stay, and the rest are left out. It
   * runs until its agent has stopped, so the next in the queue never starts beside it.
   */
  async stop(screenId: string, askId: string): Promise<void> {
    await this.#starting.get(screenId);
    const live = this.#live.find((ask) => ask.id === askId && ask.screen.id === screenId);
    if (live === undefined || live.isStopped) throw new Error("That ask isn't running any more.");
    live.isStopped = true;
    const variants = live.run.variants.map(leftUnfinished);
    await live.run.close().catch(this.options.fail);
    this.#end(live, variants);
  }

  /** Stops every agent still drafting and removes the runs' worktrees, then waits for the previews under way. */
  async close() {
    this.stopStarting();
    this.#autoRetries.close();
    this.#appChanges.stop();
    this.#stopWatching();
    this.#samples?.close();
    await this.#line.close();
    await this.#selfFixes.close();
    await this.#ahead.close();
    await Promise.all(this.#starting.values());
    await Promise.all(this.#live.map(({ run }) => run.close()));
    await Promise.all(this.#showing);
  }

  /**
   * The screen's state to grow from. An ask from the original after the screen's code changed in the branch (a
   * saved variant merged, say) starts the screen's tree again from the branch. Never while an ask runs or waits,
   * as it's only called when none does.
   */
  async #current(screen: ScreenSummary, from: string): Promise<ScreenState> {
    const screenState = this.#screenState(screen.id);
    if (from !== ROOT_ID) return screenState;
    const { repo, facts, state, branch } = this.options;
    const head = await headCommit(repo);
    const files = facts.filesFor({ kind: "screen", screen: screen.id }).map((file) => file.file);
    if ((await changedFiles(repo, screenState.rootCommit, head, files)).length === 0) return screenState;
    const fresh = await freshScreen(facts, repo, screen, branch);
    state.screens[screen.id] = fresh;
    return fresh;
  }

  #onEvent({ id: askId, screen, run, started, rejected, isStopped }: LiveAsk, event: RunEvent) {
    if (isStopped) return;
    const id = `${run.id}/${event.variant}`;
    if (event.type === "rejected") rejected.add(id);
    if (event.type === "replacing") {
      const screenState = this.#screenState(screen.id);
      screenState.asks.find((ask) => ask.id === askId)?.variants.push(id);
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

  /**
   * Ends an ask with the variants it has, however it went, and starts the next in the queue: one that made none is no
   * round, and is kept as the screen's latest empty ask.
   */
  #end(live: LiveAsk, variants: readonly Variant[]) {
    const index = this.#live.indexOf(live);
    if (index === -1) return;
    this.#live.splice(index, 1);
    const screenState = this.#screenState(live.screen.id);
    const ask = screenState.asks.find((each) => each.id === live.id);
    if (ask !== undefined) {
      ask.seconds = secondsSince(live.started);
      const ended = live.isStopped ? stoppedEnding(ask, variants) : endingOf(ask, variants);
      if (ended !== undefined) ask.ended = ended;
    }
    screenState.tree = { ...screenState.tree, variants: [...screenState.tree.variants, ...variants] };
    // One the user stopped says so, even if the agent was replying.
    const reply = live.isStopped ? undefined : live.run.reply;
    screenState.emptyAsks.push(
      ...dropEmptyAsks(screenState).map((empty) =>
        empty.id === live.id && reply !== undefined ? { ...empty, reply } : empty,
      ),
    );
    live.release();
    this.#startNext(live.screen);
    this.options.changed();
  }

  /**
   * Draws the screen's current code, so the phone shows it as soon as the screen opens, then lines up the
   * project's other screens behind it. What waited for the screen before is dropped, so none of it goes first.
   */
  showCurrent(screen: ScreenSummary) {
    this.#appChanges.stop();
    this.#ahead.lineUp([]);
    void this.#drawCurrent(screen).then(() => {
      if (this.options.state.screen === screen.id) this.#ahead.lineUp(drawOrder(this.options.facts, screen));
    });
  }

  #drawCurrent(screen: ScreenSummary): Promise<void> {
    const screenState = this.#screenState(screen.id);
    const drawing = this.#drawingCurrent.get(screenState);
    if (drawing !== undefined) return drawing;
    // It's drawn once its sample data is written.
    if (this.#samples?.isNeeded(screen.id)) return Promise.resolve();
    const showing = this.#show(screen, ROOT_ID, async () => screenState.rootCommit, "front").finally(() =>
      this.#drawingCurrent.delete(screenState),
    );
    this.#drawingCurrent.set(screenState, showing);
    return showing;
  }

  /**
   * Draws again every ready variant of the screen with no picture to show (one cut off when Codual stopped, say),
   * or whose app has changed since its preview, newest round first. Then retries a failed preview the simulator may have
   * caused, as `AutoRetries` decides; a retry still waiting for another screen is dropped.
   */
  async redrawOutdated(screen: ScreenSummary): Promise<void> {
    if (this.#retrying !== undefined && this.#retrying.screen !== screen.id) this.#retrying.leave();
    const appRevision = await this.#appRevision(screen);
    const screenState = this.#screenState(screen.id);
    const outdated = this.treeOf(screen.id)
      .variants.filter((variant) => variant.parent !== null && variant.status.state === "accepted")
      .filter((variant) => this.#needsPicture(screenState.views[variant.id], appRevision))
      .reverse();
    for (const variant of outdated) this.#showVariant(screen, variant.id);
    this.#autoRetries.retryNext();
  }

  /** Draws the open screen again once the app's files change, when its preview failed because of the app itself. */
  #waitForApp(screen: ScreenSummary, variantId: string, view: VariantView) {
    const { previewFailed, previewReason, appRevision } = view;
    if (this.#isClosing || !previewFailed || appRevision === null) return;
    if (this.options.state.screen !== screen.id) return;
    const failure = failureOf(previewReason ?? "", variantId === ROOT_ID);
    if (failure.kind === "app") this.#appChanges.waitFrom(appRevision);
  }

  /** The app's files changed: draws the open screen's designs again, inside the app as it is now. */
  #redrawInChangedApp() {
    const { facts, state, fail } = this.options;
    const screen = facts.screens().find((each) => each.id === state.screen);
    if (screen === undefined) return;
    this.showCurrent(screen);
    void this.redrawOutdated(screen).catch(fail);
  }

  /** What the app's files are now, as a name that changes with them, and each time the user has the app rebuilt. */
  async #revision(): Promise<string> {
    return `${await workingRevision(this.options.repo)}-${this.options.state.rebuiltAt}`;
  }

  /** What the app's files are now, for a screen drawn inside the app: SwiftUI's. */
  async #appRevision({ framework }: ScreenSummary): Promise<string | null> {
    return framework === "swiftui" ? this.#revision() : null;
  }

  /** Rebuild app: builds it again, for a change Codual can't see, and draws the open screen's designs inside it. */
  rebuildApp() {
    this.options.state.rebuiltAt = Date.now();
    // A preview being drawn now is in the app as it was, so it's drawn again after.
    void this.#line.drawing?.then(() => this.#redrawInChangedApp());
    this.#redrawInChangedApp();
  }

  /** Whether the app has changed since the view's preview, or it has no picture, or an older renderers' one. */
  #needsPicture(view: VariantView | undefined, appRevision: string | null): boolean {
    if (view === undefined) return false;
    if (view.appRevision !== appRevision) return true;
    if (view.previewFailed) return false;
    if (view.image === null || view.image.drawnBy !== RENDER_VERSION) return true;
    return !existsSync(path.join(this.options.previews.dir, view.image.file));
  }

  #showVariant(screen: ScreenSummary, variantId: string, place: LinePlace = "back"): Promise<void> {
    return this.#show(screen, variantId, this.#commitOf(screen.id, variantId), place);
  }

  /** Where a design's code is: the screen's root commit for its current code, else its variant's branch. */
  #commitOf(screenId: string, variantId: string): () => Promise<string> {
    if (variantId === ROOT_ID) return async () => this.#screenState(screenId).rootCommit;
    return () => branchCommit(this.options.repo, usable(this.treeOf(screenId), variantId).branch);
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
    void this.#show(screen, variantId, this.#commitOf(screen.id, variantId));
  }

  /** The error a run is fixing in the design, while one is. */
  fixingError(screenId: string, variantId: string): string | undefined {
    return this.#selfFixes.errorOf(this.#keyOf(screenId, variantId));
  }

  /** Fix it: starts one run of the agent to fix a design that crashes when it opens or doesn't build. */
  fixDesign(screen: ScreenSummary, variantId: string) {
    usable(this.treeOf(screen.id), variantId);
    const view = this.#screenState(screen.id).views[variantId];
    const key = this.#keyOf(screen.id, variantId);
    if (view === undefined || !canFixIt(view, this.#selfFixes.errorOf(key) !== undefined))
      throw new Error(CANT_FIX);
    this.#selfFixes.start({ key, screen, variantId, view }, "you");
  }

  /** Starts the agent on a fix of the design's error, from the design's own commit. */
  #startFix(screen: ScreenSummary, variantId: string, error: string, commit: string): Promise<AskRun> {
    const selection = { kind: "screen", screen: screen.id } as const;
    const fix = { text: error, mode: "fix", from: variantId, selection, keep: FIX_KEEP, count: 1 } as const;
    return this.#run(screen, commit, fix, []);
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
    const commitOf = this.#commitOf(screen.id, variantId);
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
    const appRevision = await this.#appRevision(screen);
    const { job } = await variantCode({
      repo,
      facts,
      screen,
      factsCommit,
      commit,
      rootCommit: commit,
      appRevision,
    });
    await previews.render(await this.#withSample(job));
  }

  /** The job with its screen's sample data, if it's drawn with some. */
  #withSample = async (job: PreviewJob): Promise<PreviewJob> => (await this.#samples?.addTo(job)) ?? job;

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
    view.crashDetail = null;
    const key = this.#keyOf(screen.id, variantId);
    const showing = this.#line.add(key, () => this.#draw(screen, view, variantId, commitOf), place);
    this.#showing.add(showing);
    void showing.finally(() => {
      this.#showing.delete(showing);
      // Once the line has moved on, so a retry of this same preview lines it up again; a simulator failure waits.
      if (view.previewFailed) this.#autoRetries.noteFailure(key);
      this.#autoRetries.retryNext();
      if (variantId === ROOT_ID) this.#afterOriginal(screen, view);
    });
    return showing;
  }

  /** Once the screen's own code drew, draws the designs that waited for its sample data; else has that written. */
  #afterOriginal(screen: ScreenSummary, view: VariantView) {
    if (view.previewFailed) {
      const improving = this.#improveSample(screen).catch(this.options.fail);
      this.#showing.add(improving);
      void improving.finally(() => this.#showing.delete(improving));
      return;
    }
    const { views } = this.#screenState(screen.id);
    const waited = ({ id, status }: Variant) =>
      status.state === "accepted" && views[id]?.previewFailed && needsSample(views[id].previewReason ?? "");
    for (const { id } of this.treeOf(screen.id).variants.filter(waited)) void this.#showVariant(screen, id);
  }

  /** Has the agent write the sample data the open screen needs, if it needs any, then draws the screen again. */
  async #improveSample(screen: ScreenSummary) {
    const isOpen = () => this.options.state.screen === screen.id;
    const onWrite = () => {
      this.#writing = { screenId: screen.id, startedAt: Date.now() };
      this.options.changed();
    };
    const shouldDraw = await this.#samples?.improve(screen, { isOpen, onWrite });
    if (this.#writing?.screenId === screen.id) {
      if (shouldDraw) this.options.previews.times.note("writing", Date.now() - this.#writing.startedAt);
      this.#writing = undefined;
    }
    if (shouldDraw) await this.#show(screen, ROOT_ID, this.#commitOf(screen.id, ROOT_ID), "front");
    else this.options.changed();
  }

  /**
   * Reads the variant's parts and renders its preview, all within the preview's time; whatever goes wrong fails the
   * preview, saying why. The line publishes the result once it moves on.
   */
  async #draw(screen: ScreenSummary, view: VariantView, variantId: string, commitOf: () => Promise<string>) {
    // Read before drawing, so a change made meanwhile draws it again when its screen next opens.
    let appRevision: string | null = null;
    const drawn = await withinBudget(async (outOfTime) => {
      appRevision = await this.#appRevision(screen);
      return this.#render({ screen, view, variantId, commitOf, appRevision, outOfTime });
    }, this.options.previewTries?.budgetMs).catch((error: unknown) => failPreview(view, messageOf(error)));
    if (drawn === OUT_OF_TIME) failPreview(view, TOOK_TOO_LONG);
    view.appRevision = appRevision;
    this.#waitForApp(screen, variantId, view);
    // Before the line moves on, so no snapshot shows a crash that is about to be fixed as stopped working.
    if (view.previewFailed && variantId !== ROOT_ID)
      this.#selfFixes.afterCrash({ key: this.#keyOf(screen.id, variantId), screen, variantId, view });
  }

  /** Renders the variant's code into its view, writing nothing once time ran out, and letting its renderer go then. */
  async #render({ screen, view, variantId, commitOf, appRevision, outOfTime }: Rendering) {
    const { repo, facts, previews } = this.options;
    const commit = await commitOf();
    const { rootCommit } = this.#screenState(screen.id);
    const { factsCommit } = this.options;
    const code = await variantCode({ repo, facts, screen, factsCommit, commit, rootCommit, appRevision });
    const job = await this.#withSample(code.job);
    if (outOfTime.aborted) return;
    // A renderer stuck past the preview's time is stopped, so the next preview starts afresh.
    const giveUp = () => void previews.giveUp(job);
    outOfTime.addEventListener("abort", giveUp, { once: true });
    const preview = await previews.render(job);
    outOfTime.removeEventListener("abort", giveUp);
    if (outOfTime.aborted) return;
    if (variantId === ROOT_ID) this.#samples?.noteDrawing(job, preview);
    view.regions = placedRegions(code.parts, preview.ok ? preview.elements : [], variantId);
    if (!preview.ok) {
      failPreview(view, preview.error, preview.crashDetail);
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
    const { rootCommit } = this.#screenState(screen.id);
    const appRevision = await this.#appRevision(screen);
    const { job } = await variantCode({
      repo,
      facts,
      screen,
      factsCommit,
      commit,
      rootCommit,
      appRevision,
      drafted,
    });
    if (!(await previews.ready(job.platform))) return undefined;
    const preview = await previews.render(await this.#withSample(job));
    return preview.ok ? { png: await previews.picture(preview.file) } : { error: preview.error };
  }

  #screenState(screenId: string): ScreenState {
    const screenState = this.options.state.screens[screenId];
    if (screenState === undefined) throw new Error("That screen isn't open.");
    return screenState;
  }
}

/** An ask as it's saved once sent, before its run has variants. */
function savedAsk(id: string, sent: SentAsk, references: SavedReference[]): SavedAsk {
  const { text, mode, quickAsk, from, selection, keep } = sent;
  const count = countOf(sent);
  return {
    id,
    text,
    mode,
    quickAsk,
    from,
    selection,
    ...("screenName" in sent && sent.screenName !== undefined && { screenName: sent.screenName }),
    keep,
    variants: [],
    count,
    seconds: null,
    startedAt: Date.now(),
    references,
  };
}

const countOf = (sent: SentAsk) => (sent.mode === "explore" ? sent.count : 1);

/** What sending an ask changes on its screen, whenever it starts: its locks become Fixed; the empty ask shown goes. */
function takeSent(screenState: ScreenState, { quickAsk, keepOnce, keep }: SentAsk) {
  // A quick or starter ask's preset, or an Ask again's, is for that ask alone; Fixed stays as the user set it.
  if (quickAsk === null && keepOnce === undefined) screenState.fixed = keep;
  screenState.emptyAsks.pop();
}

const secondsSince = (started: number) => Math.round((Date.now() - started) / MS_PER_SECOND);

/** A failed preview, with the first line of why, cut short to fit under the phone, and all that was said of it. */
function failPreview(view: VariantView, error: string, detail = error.trim()) {
  const [line = ""] = error.trim().split("\n");
  view.previewFailed = true;
  view.crashDetail = redacted(detail).slice(0, MAX_ERROR_LENGTH);
  view.previewReason =
    line.length > MAX_REASON_LENGTH ? `${line.slice(0, MAX_REASON_LENGTH - 1).trimEnd()}…` : line;
}

/** A variant still drafting when its ask was stopped, which never finishes. */
const leftUnfinished = (variant: Variant): Variant =>
  variant.status.state === "drafting"
    ? { ...variant, status: { state: "failed", reason: STOPPED_BY_YOU } }
    : variant;

/** A stopped ask that made its count before it stopped ended as any other; one short of it was stopped. */
function stoppedEnding(ask: SavedAsk, variants: readonly Variant[]) {
  return endingOf(ask, variants) === undefined ? undefined : ("stopped" as const);
}

/** Whether an ask is about the open screen, with something left free to change. */
function checkAsk(screen: ScreenSummary, { selection, keep }: WordedAsk) {
  const screens = selection.kind === "flow" ? selection.screens : [selection.screen];
  if (screens.some((id) => id !== screen.id)) throw new Error("Ask about the screen that's open.");
  if (!leavesRoom(keep)) throw new Error(NO_ROOM);
}
