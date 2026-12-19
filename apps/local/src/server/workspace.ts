import { existsSync } from "node:fs";
import path from "node:path";
import {
  type Aspect,
  ancestors,
  archivedVariants,
  type Find,
  leavesRoom,
  NO_ROOM,
  nearestKept,
  pick,
  type Tree,
} from "@codual/variants-core";
import type { AppFacts, FactsProvider, MoreFinds, ScreenSummary } from "@codual/variants-runner";
import type {
  AskRequestBody,
  DesignCommits,
  PullRequestPlan,
  Snapshot,
  StartedAsk,
  SuggestionRecord,
} from "../api.js";
import { applyVariant, undoVariant } from "./apply-variant.js";
import { archivedAfter, isArchivedDesign, PICK_ARCHIVED } from "./archive.js";
import type { StartRun } from "./ask-run.js";
import { Asking } from "./asking.js";
import { designBranches, explainTooManyBranches, freeDesignBranch, hasBranch } from "./design-branch.js";
import type { GithubRepo } from "./github-address.js";
import { GithubWatch } from "./github-watch.js";
import { messageOf } from "./message-of.js";
import type { PreviewTries } from "./preview-retries.js";
import type { Previews } from "./previews.js";
import { openPullRequest, type PullRequestState } from "./pull-request.js";
import { checkHeadIsPushed, checkRemote } from "./push-design.js";
import { branchCommit, currentBranch, DETACHED, headCommit, patch } from "./repo.js";
import type { WriteSample } from "./sample-data.js";
import type { SavedReferences } from "./saved-references.js";
import { SavesBeforeFix } from "./saves-before-fix.js";
import { openScreen, usable } from "./screen-state.js";
import { crashOf } from "./self-fix.js";
import { givenOrOwnName, layoutNoteOf, ROOT_ID, snapshotOf, unscannedNote } from "./snapshot.js";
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
  /** Where each ask's references are kept, for Ask again, Edit and Redo. */
  references: SavedReferences;
  startRun: StartRun;
  /** Asks the user's coding agent to search the web for examples to borrow style from; absent when it can't. */
  findInspiration?: (query: string, signal: AbortSignal, more?: MoreFinds) => Promise<Find[]>;
  /** Asks the user's coding agent for a SwiftUI screen's sample data; absent when it can't. */
  writeSample?: WriteSample;
  project: { name: string; agent: string };
  /** How previews are tried; `PREVIEW_BUDGET_MS` and `RETRY_WAIT_MS` by default. */
  previewTries?: PreviewTries;
  /** `UNDO_WINDOW_MS` by default. */
  undoWindowMs?: number;
}

/** The plan the page showed the user, as far as it showed one. */
type ShownPlan = Partial<Pick<PullRequestPlan, "branch" | "base">>;

interface PullRequestOptions extends ShownPlan {
  /** When given, kept for the project: `false` once the user says not to ask again. */
  asksBeforePullRequest?: boolean | undefined;
}

/** The variant saved last this session, with the branch and commit saving made, so it can be undone. */
interface LastSave {
  screen: string;
  variant: string;
  branch: string;
  commit: string;
  /** When it was saved, in milliseconds. */
  at: number;
}

/** How long after a save its Undo is taken: a little longer than the toast that offers it shows. */
export const UNDO_WINDOW_MS = 30_000;
const NO_BASE = "No branch is checked out for the pull request to go into. Check one out, then try again.";
const TOO_LATE =
  "Only the branch saved last can be undone, and only right after saving. Delete it yourself if you don't want it.";

/**
 * The page's data and actions over the project: the open screen, its variants tree and asks, putting a variant on
 * the phone and using it. Each change publishes a new snapshot and is saved.
 */
export class Workspace {
  readonly #listeners = new Set<() => void>();
  /** Actions still going, which closing waits for. */
  readonly #acting = new Set<Promise<void>>();
  readonly #suggestions = new Map<string, SuggestionRecord[]>();
  readonly #asking: Asking;
  #using: Promise<void> = Promise.resolve();
  #lastSave: LastSave | undefined;
  #undoExpiry: NodeJS.Timeout | undefined;
  readonly #undoWindowMs: number;
  readonly #github: GithubWatch;
  /** Stars and archiving change one at a time, each saved before the next, so one that fails puts back only its own change. */
  #marking: Promise<void> = Promise.resolve();
  #search: AbortController | undefined;
  /** Searches still stopping their agent and removing their folder, which closing waits for. */
  readonly #searches = new Set<Promise<void>>();
  #snapshot: Snapshot;
  #error: string | null = null;
  readonly #savesBeforeFix: SavesBeforeFix;

  private constructor(
    private readonly options: WorkspaceOptions,
    private readonly state: WorkspaceState,
    private readonly branch: string,
    factsCommit: string,
  ) {
    const changed = () => this.#changed();
    const fail = (error: unknown) => this.#fail(error);
    const save = () => options.store.save(this.#saved());
    this.#asking = new Asking({ ...options, factsCommit, state, branch, changed, save, fail });
    this.#undoWindowMs = options.undoWindowMs ?? UNDO_WINDOW_MS;
    this.#github = new GithubWatch(options.repo, () => this.#publish());
    this.#savesBeforeFix = new SavesBeforeFix(options.repo, () => this.#publish());
    void this.#savesBeforeFix.readAgain(state);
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
    await workspace.#asking.redrawOutdated(screen);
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
      await this.#asking.redrawOutdated(screen);
    });
  }

  ask(body: AskRequestBody): Promise<StartedAsk> {
    return this.#act(() => this.#asking.ask(this.#open().screen, body));
  }

  /** Stops an ask on the open screen that is still being answered, keeping the variants ready so far. */
  stop(askId: string): Promise<void> {
    return this.#act(() => this.#asking.stop(this.#open().screen.id, askId));
  }

  /** Start: starts a queue waiting since Codual started, with its first ask. */
  startQueue(askId: string): Promise<void> {
    return this.#act(async () => this.#asking.startQueue(askId));
  }

  /** Takes an ask out of the queue, before it starts. */
  unqueue(askId: string): Promise<void> {
    return this.#act(async () => this.#asking.unqueue(askId));
  }

  /** Lets go of an ask that made nothing. Its run's logs stay. */
  dismissEmptyAsk(askId: string) {
    const screenState = Object.values(this.state.screens).find(({ emptyAsks }) =>
      emptyAsks.some(({ id }) => id === askId),
    );
    if (screenState === undefined) return;
    screenState.emptyAsks = screenState.emptyAsks.filter(({ id }) => id !== askId);
    this.#changed();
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

  /**
   * Puts a variant on a screen's phone, as the window in use says: the chat's next ask grows from it, and the screen
   * opens on it again.
   */
  pick(screenId: string, variantId: string) {
    const { current } = setShownDesign(this.#asking.treeOf(screenId), variantId);
    const screenState = this.state.screens[screenId];
    if (screenState === undefined || screenState.tree.current === current) return;
    if (isArchivedDesign(screenState, current)) throw new Error(PICK_ARCHIVED);
    screenState.tree.current = current;
    this.#changed();
  }

  /** Load again: draws a failed preview of the open screen once more, with a fresh set of automatic tries. */
  retryPreview(variantId: string): Promise<void> {
    return this.#act(async () => this.#asking.retryPreview(this.#open().screen, variantId));
  }

  /** Rebuild app: builds the app again, then draws the open screen and its designs inside it. */
  rebuildApp(): Promise<void> {
    return this.#act(async () => this.#asking.rebuildApp());
  }

  /** Fix it: starts one run of the agent to fix a design of the open screen that crashes when it opens. */
  fixDesign(variantId: string): Promise<void> {
    return this.#act(async () => this.#asking.fixDesign(this.#open().screen, variantId));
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
    const screenState = this.#markable(screenId, variantId, "Your current screen keeps its name.");
    const { [variantId]: _replaced, ...others } = screenState.names;
    screenState.names = name === "" ? others : { ...others, [variantId]: name };
    this.#changed();
  }

  /**
   * Stars a variant, or takes its star away, once that's saved; one that can't be saved goes back, and only the page
   * that asked hears why.
   */
  star(screenId: string, variantId: string, isStarred: boolean): Promise<void> {
    return this.#mark(() => this.#star(screenId, variantId, isStarred));
  }

  async #star(screenId: string, variantId: string, isStarred: boolean) {
    const screenState = this.#markable(screenId, variantId, "Your current screen can't be starred.");
    const wasStarred = screenState.starred.includes(variantId);
    const setStar = (isOn: boolean) => {
      const others = screenState.starred.filter((id) => id !== variantId);
      screenState.starred = isOn ? [...others, variantId] : others;
    };
    setStar(isStarred);
    await this.#saveMark("a star", () => setStar(wasStarred));
  }

  /**
   * Archives rounds, or restores them, as a star is saved. A phone showing an archived design moves to the nearest
   * kept one up its path; nothing else of them changes.
   */
  archive(screenId: string, rounds: readonly string[], isArchived: boolean): Promise<void> {
    // In the screen's turn, so no ask sent before it starts from what it archives.
    return this.#mark(() => this.#asking.inTurn(screenId, () => this.#archive(screenId, rounds, isArchived)));
  }

  async #archive(screenId: string, rounds: readonly string[], isArchived: boolean) {
    const screenState = this.state.screens[screenId];
    if (screenState === undefined) throw new Error("That screen isn't open.");
    const { archived, tree } = screenState;
    const wasCurrent = tree.current;
    screenState.archived = archivedAfter(screenState, rounds, isArchived);
    const hidden = archivedVariants(screenState.asks, screenState.archived);
    const moved = nearestKept(this.#asking.treeOf(screenId), tree.current, hidden);
    tree.current = moved;
    await this.#saveMark("what's archived", () => {
      screenState.archived = archived;
      // A design put on the phone meanwhile stays.
      if (tree.current === moved) tree.current = wasCurrent;
    });
  }

  #mark(change: () => Promise<void>): Promise<void> {
    const marking = this.#marking.then(change);
    this.#marking = marking.catch(() => undefined);
    return marking;
  }

  /** Shows a changed mark and saves it; one that can't be saved goes back, and only the page that asked hears why. */
  async #saveMark(what: string, putBack: () => void) {
    this.#publish();
    try {
      await this.options.store.save(this.#saved());
    } catch (error) {
      console.error(`Codual couldn't save ${what}: ${messageOf(error)}`);
      putBack();
      // Saved again, since another change may have saved this one meanwhile.
      this.#changed();
      throw new Error("Codual couldn't save it to disk.");
    }
  }

  /** Saves a variant as a new branch of its own, once: one already saved keeps the branch it has. */
  use(variantId: string): Promise<void> {
    return this.#act(() => this.#serially(() => this.#use(variantId)));
  }

  /**
   * Opens a pull request for a variant on GitHub, saving it as a branch first when it isn't, into the branch that is
   * checked out. Once: a variant with a pull request keeps it, and so does a branch that has one on GitHub.
   */
  createPullRequest(
    variantId: string,
    { asksBeforePullRequest, ...shownPlan }: PullRequestOptions = {},
  ): Promise<void> {
    // Kept for the project, whatever comes of this pull request.
    if (asksBeforePullRequest !== undefined) this.state.asksBeforePullRequest = asksBeforePullRequest;
    return this.#act(() => this.#serially(() => this.#createPullRequest(variantId, shownPlan)));
  }

  /** Refused, in a sentence, when no pull request can be opened as things are now. */
  async planPullRequest(variantId: string): Promise<PullRequestPlan> {
    const { github, branch, base } = await this.#readPlan(variantId);
    return { branch, repo: github.name, base };
  }

  checkGithub(): Promise<void> {
    return this.#untilClosed(async () => {
      const status = await this.#github.readStatus();
      if (!status.ok || !this.#github.isSweepDue()) return;
      // Marked before asking, so two pages opening together sweep once.
      this.#github.markSwept();
      await this.#trackPullRequests(status.repo);
    });
  }

  /** Forgets the saved branches deleted from the repository since, so their variants can be saved again. */
  forgetDeletedBranches(): Promise<void> {
    return this.#serially(async () => {
      const kept = new Set(await designBranches(this.options.repo));
      const screens = Object.values(this.state.screens);
      const isAnyGone = screens.some(({ saved }) => Object.values(saved).some((branch) => !kept.has(branch)));
      if (!isAnyGone) return;
      for (const screenState of screens) {
        const still = Object.entries(screenState.saved).filter(([, branch]) => kept.has(branch));
        screenState.saved = Object.fromEntries(still);
      }
      this.#changed();
    });
  }

  /**
   * Deletes the branch the variant saved last was saved as, within `UNDO_WINDOW_MS` of saving and while it is as
   * saving left it. A refusal is the answer's alone, never the snapshot's error: the toast that asked says it once.
   */
  undoUse(variantId: string): Promise<void> {
    return this.#serially(() => this.#undoUse(variantId));
  }

  /** Work on the saved branches, one at a time, so each sees the branches the one before made. */
  #serially(work: () => Promise<void>): Promise<void> {
    const working = this.#using.then(work);
    this.#using = working.catch(() => undefined);
    return working;
  }

  /** The patch a variant of the open screen makes to the code its tree grew from. */
  async diff(variantId: string): Promise<string> {
    const { base, design } = await this.commits(variantId);
    return patch(this.options.repo, base, design);
  }

  /** Where a variant of the open screen is in the app's git: the commit its tree grew from, and its own. */
  async commits(variantId: string): Promise<DesignCommits> {
    const { screen, state: screenState } = this.#open();
    const variant = usable(this.#asking.treeOf(screen.id), variantId);
    return { base: screenState.rootCommit, design: await branchCommit(this.options.repo, variant.branch) };
  }

  /** Stops every agent still drafting, removes the runs' worktrees, then stops the renderer and finishes saving. */
  async close() {
    // An ask still starting adds its run first; closed runs send no more events, so no preview starts after these.
    this.#search?.abort();
    clearTimeout(this.#undoExpiry);
    // First, so a run ending meanwhile starts no other.
    this.#asking.stopStarting();
    await Promise.all([...this.#acting, ...this.#searches, this.#marking]);
    await this.#asking.close();
    await this.options.previews.stop();
    await this.options.store.idle();
  }

  async #use(variantId: string) {
    const { repo } = this.options;
    const { screen, state: screenState } = this.#open();
    const savedAs = screenState.saved[variantId];
    if (savedAs !== undefined && (await hasBranch(repo, savedAs))) return;
    const tree = this.#asking.treeOf(screen.id);
    const commitOf = (id: string) => branchCommit(repo, usable(tree, id).branch);
    const grewThrough = ancestors(tree, variantId).filter((variant) => variant.parent !== null);
    const chain = [
      screenState.rootCommit,
      ...(await Promise.all(grewThrough.map(({ id }) => commitOf(id)))),
    ] as const;
    const name = givenOrOwnName(screenState, usable(tree, variantId));
    const result = await applyVariant({ repo, chain, commit: await commitOf(variantId), name });
    if (!result.ok) throw new Error(result.reason);
    screenState.saved = { ...screenState.saved, [variantId]: result.branch };
    const { branch, commit } = result;
    this.#lastSave = { screen: screen.id, variant: variantId, branch, commit, at: Date.now() };
    clearTimeout(this.#undoExpiry);
    // Forgetting the save when its time is up doesn't depend on two clocks agreeing to the millisecond.
    this.#undoExpiry = setTimeout(() => {
      this.#lastSave = undefined;
      this.#publish();
    }, this.#undoWindowMs);
  }

  /** What a pull request for a variant would push, and where, as things are now. */
  async #readPlan(variantId: string) {
    const status = await this.#github.readStatus();
    if (!status.ok) throw new Error(status.reason);
    const base = await currentBranch(this.options.repo);
    if (base === DETACHED) throw new Error(NO_BASE);
    return { github: status.repo, branch: await this.#planBranch(variantId), base };
  }

  /** The branch the variant is saved as, or the one saving would make now. */
  async #planBranch(variantId: string): Promise<string> {
    const { screen, state: screenState } = this.#open();
    const saved = screenState.saved[variantId];
    if (saved !== undefined) return saved;
    const name = givenOrOwnName(screenState, usable(this.#asking.treeOf(screen.id), variantId));
    const branch = await freeDesignBranch(this.options.repo, name);
    if (branch === undefined) throw new Error(explainTooManyBranches(name));
    return branch;
  }

  async #createPullRequest(variantId: string, shownPlan: ShownPlan) {
    const { repo, previews } = this.options;
    const { screen, state: screenState } = this.#open();
    const existing = screenState.pullRequests[variantId];
    if (existing?.state === "merged") throw new Error("This design's pull request was merged.");
    if (existing !== undefined) return;
    const plan = await this.#readPlan(variantId);
    checkPlanIsCurrent(shownPlan, plan);
    const { github, base } = plan;
    // Everything that can refuse does so before the variant is saved, so a refusal leaves no branch behind.
    await checkRemote(repo, base);
    if (screenState.saved[variantId] === undefined) await checkHeadIsPushed(repo, base);
    await this.#use(variantId);
    // A branch saved for a pull request is never Codual's to delete, so its save has no Undo.
    this.#lastSave = undefined;
    const branch = screenState.saved[variantId];
    if (branch === undefined) throw new Error("That variant isn't saved as a branch.");
    const variant = usable(this.#asking.treeOf(screen.id), variantId);
    const pictureOf = (id: string) => {
      const file = screenState.views[id]?.image?.file;
      const picture = file === undefined ? undefined : path.join(previews.dir, file);
      return picture !== undefined && existsSync(picture) ? picture : undefined;
    };
    const pullRequest = await openPullRequest({
      repo,
      github,
      branch,
      base,
      name: givenOrOwnName(screenState, variant),
      asked: screenState.asks.find((ask) => ask.variants.includes(variantId))?.text ?? "",
      why: variant.summary ?? "",
      crash: crashOf(screenState.views[variantId]),
      pictures: { before: pictureOf(ROOT_ID), after: pictureOf(variantId) },
    });
    screenState.pullRequests = { ...screenState.pullRequests, [variantId]: pullRequest };
  }

  /** A merged pull request stays the design's, marked so; a closed one is forgotten, so the design can get another. */
  async #trackPullRequests(github: GithubRepo) {
    const open = Object.values(this.state.screens).flatMap((screenState) =>
      Object.values(screenState.pullRequests).filter(({ state }) => state === "open"),
    );
    // GitHub is asked outside the queue of saves and pull requests, so no button waits on it.
    const states = await this.#github.readPullRequestStates(
      github,
      open.map(({ number }) => number),
    );
    const isAnyDone = [...states.values()].some((state) => state === "merged" || state === "closed");
    if (!isAnyDone) return;
    await this.#serially(async () => {
      for (const screenState of Object.values(this.state.screens)) {
        screenState.pullRequests = updatePullRequests(screenState.pullRequests, states);
      }
      this.#changed();
    });
  }

  #undoableSave(screenId: string): LastSave | undefined {
    const last = this.#lastSave;
    const isRecent = last !== undefined && Date.now() - last.at <= this.#undoWindowMs;
    return isRecent && last.screen === screenId ? last : undefined;
  }

  async #undoUse(variantId: string) {
    const { screen, state: screenState } = this.#open();
    const last = this.#undoableSave(screen.id);
    if (last?.variant !== variantId) throw new Error(TOO_LATE);
    const result = await undoVariant({ repo: this.options.repo, branch: last.branch, commit: last.commit });
    if (!result.ok) throw new Error(result.reason);
    const { [variantId]: _undone, ...others } = screenState.saved;
    screenState.saved = others;
    this.#lastSave = undefined;
    this.#changed();
  }

  /** A screen's state, when the person can name or star this variant of it. */
  #markable(screenId: string, variantId: string, notOnCurrent: string): ScreenState {
    const screenState = this.state.screens[screenId];
    const variant = this.#asking.treeOf(screenId).variants.find(({ id }) => id === variantId);
    if (screenState === undefined || variant === undefined) throw new Error("That variant is gone.");
    if (variant.parent === null) throw new Error(notOnCurrent);
    return screenState;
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
    return this.#untilClosed(() => acting);
  }

  /** Runs work that closing waits for, so nothing changes or saves once the workspace has closed. */
  #untilClosed<T>(work: () => Promise<T>): Promise<T> {
    const working = work();
    const settled = working.then(
      () => undefined,
      () => undefined,
    );
    this.#acting.add(settled);
    void settled.finally(() => this.#acting.delete(settled));
    return working;
  }

  #fail(error: unknown) {
    this.#error = messageOf(error);
    this.#changed();
  }

  #changed() {
    void this.#savesBeforeFix.readAgain(this.state);
    void this.options.store.save(this.#saved()).catch((error: unknown) => {
      console.error(`Codual couldn't save the variants tree: ${messageOf(error)}`);
    });
    this.#publish();
  }

  #publish() {
    this.#snapshot = this.#build();
    for (const listener of this.#listeners) listener();
  }

  /** The state with each tree as the page sees it, so variants still drafting are saved too. */
  #saved(): WorkspaceState {
    const screens = Object.entries(this.state.screens).map(([id, screenState]) => [
      id,
      this.#asking.savedScreen(id, screenState),
    ]);
    return { ...this.state, screens: Object.fromEntries(screens) };
  }

  #build(): Snapshot {
    const { screen, state: screenState } = this.#open();
    const suggestions = this.#suggestions.get(screen.id) ?? screenSuggestions(this.options.facts, screen);
    this.#suggestions.set(screen.id, suggestions);
    const tree = this.#asking.treeOf(screen.id);
    return snapshotOf({
      project: {
        ...this.options.project,
        branch: this.branch,
        github: this.#github.status,
        asksBeforePullRequest: this.state.asksBeforePullRequest,
        canFind: this.options.findInspiration !== undefined,
      },
      undoableSave: this.#undoableSave(screen.id)?.variant ?? null,
      screens: this.options.facts.screens(),
      state: this.state,
      screen,
      screenState,
      tree,
      rejected: this.#asking.rejectedOn(screen.id),
      isQueueHeld: this.#asking.isHeld(screen.id),
      livePreview: (variantId) => this.#asking.previewPhase(screen, variantId),
      isOutOfTries: (variantId) => this.#asking.isOutOfTries(screen.id, variantId),
      fixingError: (variantId) => this.#asking.fixingError(screen.id, variantId),
      isSavedBeforeFix: (variantId) => this.#savesBeforeFix.has(screen.id, variantId),
      suggestions,
      layoutNote: layoutNoteOf(this.options.facts, screen.id),
      unscanned: unscannedNote(this.options.facts.skipped),
      error: this.#error,
    });
  }
}

type PullRequests = ScreenState["pullRequests"];

/** The pull requests as GitHub now says they are: merged ones marked, closed ones gone, the rest as they were. */
function updatePullRequests(
  pullRequests: PullRequests,
  states: ReadonlyMap<number, PullRequestState | undefined>,
): PullRequests {
  const kept = Object.entries(pullRequests).filter(([, { number }]) => states.get(number) !== "closed");
  const marked = kept.map(([variantId, pullRequest]) => {
    const isMerged = states.get(pullRequest.number) === "merged";
    return [variantId, isMerged ? { ...pullRequest, state: "merged" as const } : pullRequest];
  });
  return Object.fromEntries(marked);
}

/** Refuses when the plan the page showed the user is no longer what would happen. */
function checkPlanIsCurrent(shownPlan: ShownPlan, plan: Required<ShownPlan>) {
  if (shownPlan.base !== undefined && shownPlan.base !== plan.base) {
    throw new Error(
      `Your project is on ${plan.base} now, not ${shownPlan.base}. Create the pull request again.`,
    );
  }
  if (shownPlan.branch !== undefined && shownPlan.branch !== plan.branch) {
    throw new Error(
      `The branch would be ${plan.branch} now, not ${shownPlan.branch}. Create the pull request again.`,
    );
  }
}

const NOT_PICKED =
  "Codual couldn't save what's on the phone, so your agent still asks from what was there before.";

/** Puts a variant on a screen's phone, saying why in plain words when it can't, as when it's still being drafted. */
function setShownDesign(tree: Tree, variantId: string): Tree {
  try {
    return pick(tree, variantId);
  } catch {
    throw new Error(NOT_PICKED);
  }
}

const screenIn = (facts: AppFacts, id: string) => facts.screens().find((screen) => screen.id === id);
