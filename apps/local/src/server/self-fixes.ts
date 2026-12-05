import type { ScreenSummary } from "@codual/variants-runner";
import type { AskRun } from "./ask-run.js";
import { branchCommit, deleteBranchAt, moveBranch } from "./repo.js";
import { crashOf, fixesByItself } from "./self-fix.js";
import type { FixRuns, VariantView } from "./store.js";

/** A design of the open screen whose preview failed, under its preview's key in line. */
export interface CrashedDesign {
  key: string;
  screen: ScreenSummary;
  variantId: string;
  view: VariantView;
}

export interface SelfFixesOptions {
  repo: string;
  branchOf: (design: CrashedDesign) => Promise<{ branch: string; commit: string }>;
  /** Starts the agent on a fix run of the design's code at `commit`, given all the renderer said of its crash. */
  startRun: (design: CrashedDesign, crash: string, commit: string) => Promise<AskRun>;
  redraw: (design: CrashedDesign) => Promise<void>;
  changed: () => void;
  fail: (error: unknown) => void;
}

/**
 * A fix under way: the crash it fixes in one line, as the page shows it, and in full, as the agent gets it; its run
 * once started, which closing stops; and when it is over.
 */
interface Fixing {
  crash: string;
  crashDetail: string | null;
  run: AskRun | undefined;
  done: Promise<void>;
}

/**
 * The agent's runs to fix designs that crash when they open, one run per try. A run that makes a fix moves the
 * design's own branch onto it, then the design is drawn again, still as fixing; a crash after that may start the next.
 */
export class SelfFixes {
  readonly #fixing = new Map<string, Fixing>();
  #isClosed = false;
  #markClosed = () => {};
  readonly #closed = new Promise<void>((resolve) => {
    this.#markClosed = resolve;
  });

  constructor(private readonly options: SelfFixesOptions) {}

  crashOf(key: string): string | undefined {
    return this.#fixing.get(key)?.crash;
  }

  /** Starts a fix run when the design's crash calls for one by itself. */
  afterCrash(design: CrashedDesign) {
    if (!this.#fixing.has(design.key) && fixesByItself(design.view)) this.start(design, "crash");
  }

  /** Starts a fix run, counted at once, so one that breaks still uses up its try. */
  start(design: CrashedDesign, startedBy: FixRuns["startedBy"]) {
    if (this.#isClosed) return;
    const { view } = design;
    view.fixRuns = { startedBy, count: (view.fixRuns?.count ?? 0) + 1 };
    const fixing: Fixing = {
      crash: view.previewReason ?? "",
      crashDetail: view.crashDetail,
      run: undefined,
      done: Promise.resolve(),
    };
    this.#fixing.set(design.key, fixing);
    fixing.done = this.#fix(design, fixing)
      .catch(this.options.fail)
      .finally(() => {
        this.#fixing.delete(design.key);
        if (!this.#isClosed) this.afterCrash(design);
        this.options.changed();
      });
  }

  /** Stops every fix run and waits for each to put the design back as it was; none starts after. */
  async close() {
    this.#isClosed = true;
    this.#markClosed();
    const fixes = [...this.#fixing.values()];
    await Promise.all(fixes.map(({ run }) => run?.close()));
    await Promise.all(fixes.map(({ done }) => done));
  }

  async #fix(design: CrashedDesign, fixing: Fixing) {
    const { branch, commit } = await this.options.branchOf(design);
    if (this.#isClosed) return;
    const run = await this.options.startRun(design, fixing.crashDetail ?? fixing.crash, commit);
    if (this.#isClosed) return run.close();
    fixing.run = run;
    // Closing ends the wait too, so it never waits for an agent slow to exit.
    await Promise.race([run.done, this.#closed]);
    if (this.#isClosed) return;
    await run.close();
    const fixed = run.variants.find(({ status }) => status.state === "accepted");
    if (fixed === undefined) return this.options.redraw(design);
    const fixCommitBefore = design.view.fixCommit;
    const fixedCommit = await this.#land(design, { branch, commit }, fixed.branch);
    // Closing drops the redraw, so a fix not yet seen to open is undone too.
    if (!this.#isClosed) await this.options.redraw(design);
    if (!this.#isClosed && crashOf(design.view) === undefined) return;
    // A fix that still crashes is undone, so the design is always its own code or a fix that opens.
    await moveBranch(this.options.repo, branch, fixedCommit, commit);
    Object.assign(design.view, {
      fixCommit: fixCommitBefore,
      previewFailed: true,
      previewReason: fixing.crash,
      crashDetail: fixing.crashDetail,
    });
  }

  /**
   * Puts the fix on the design's own branch, if it is still where the run started, and drops the run's branch;
   * returns the fix's commit.
   */
  async #land(crashed: CrashedDesign, design: { branch: string; commit: string }, fixBranch: string) {
    const { view } = crashed;
    const { repo } = this.options;
    const fixedCommit = await branchCommit(repo, fixBranch);
    await moveBranch(repo, design.branch, design.commit, fixedCommit);
    await deleteBranchAt(repo, fixBranch, fixedCommit);
    // It shows the design from before the fix.
    view.image = null;
    view.fixCommit = fixedCommit;
    return fixedCommit;
  }
}
