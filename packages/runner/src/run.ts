import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveInside, type Tree, type Variant, type VariantStatus } from "@variance/core";
import type { CodeSpan, ScreenFacts } from "@variance/fingerprint";
import type { AgentAdapter, ToolServer } from "./adapters.js";
import { type AgentExit, type AgentProcess, exitReason, startAgentProcess } from "./agent-process.js";
import { type DraftState, removeDrafts } from "./drafts.js";
import { type AppFacts, screenCode, unreadableLayoutMessage } from "./facts.js";
import { type Plan, planProblems, sharedConcept } from "./plan.js";
import { retriesLeft, reviewDraft } from "./review.js";
import {
  agentInstruction,
  DEFAULT_AGENT_TIMEOUT_MS,
  MAX_RETRIES,
  type PlanResult,
  type RunEvent,
  type RunOptions,
  type RunRequest,
  type StartOptions,
  type SubmitResult,
  type VariantNumber,
} from "./run-schema.js";
import { type RunSetup, setUpRun } from "./run-setup.js";
import { commitChanges } from "./worktrees.js";

const LOG_FILE = "agent.log";

/** One ask answered by the agent: `count` variants, each on its own branch and worktree, checked as submitted. */
export class Run {
  #tree: Tree;
  #planned = false;
  #queue: Promise<unknown> = Promise.resolve();
  #agent: AgentProcess | undefined;
  #closed = false;
  readonly #configFiles: string[] = [];
  readonly #listeners = new Set<(event: RunEvent) => void>();

  readonly id: string;
  readonly dir: string;
  readonly request: RunRequest;
  private readonly drafts: readonly DraftState[];
  private readonly app: AppFacts;
  private readonly base: ScreenFacts;
  private readonly part: CodeSpan | undefined;
  private readonly parent: Variant;
  private readonly examples: readonly string[];

  private constructor(setup: RunSetup) {
    this.id = setup.id;
    this.dir = setup.dir;
    this.request = setup.request;
    this.drafts = setup.drafts;
    this.app = setup.app;
    this.base = setup.base;
    this.part = setup.part;
    this.parent = setup.parent;
    this.examples = setup.examples;
    this.#tree = setup.tree;
  }

  /** Creates the run's folder, one branch and worktree per variant from the base commit, and the base facts. */
  static async create(input: RunRequest, options: RunOptions): Promise<Run> {
    return new Run(await setUpRun(input, options));
  }

  get tree(): Tree {
    return this.#tree;
  }

  /** This run's own variants, as the tree now has them. */
  get variants(): readonly Variant[] {
    return this.#tree.variants.filter((variant) => this.drafts.some((draft) => draft.id === variant.id));
  }

  /** Listens to the run's events; returns a function that stops listening. */
  subscribe(listener: (event: RunEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * What the agent needs to draft: the ask, the selection and its files, Keep, each variant's folder, the concept
   * of the variant it starts from, and any reference examples for the screen.
   */
  context() {
    const { ask, selection, keep, platform, mode, count } = this.request;
    const files = screenCode(this.app, selection);
    return {
      ask,
      selection,
      keep,
      platform,
      mode,
      count,
      files,
      related: this.app.filesFor(selection).filter((file) => !files.includes(file.file)),
      maxRetries: MAX_RETRIES,
      earlierLabels: this.#earlier("label"),
      earlierConcepts: this.#earlier("concept"),
      startsFrom: this.#startsFrom(),
      examples: this.examples,
      variants: this.drafts.map((draft) => ({
        number: draft.number,
        folder: path.basename(draft.worktree.dir),
        label: draft.label ?? null,
        state: draft.state,
      })),
    };
  }

  /** Takes the agent's `count` directions if they differ enough and respect Keep; they can change until a submit. */
  plan(plan: Plan): PlanResult {
    if (this.drafts.some((draft) => draft.attempts > 0)) {
      throw new Error("The variants are already being submitted, so the plan can't change.");
    }
    // A refine keeps the concept of the variant it refines, so only an explore must find new ones.
    const problems = planProblems(plan, {
      ...this.request,
      earlierLabels: this.#earlier("label"),
      earlierConcepts: this.request.mode === "explore" ? this.#earlier("concept") : [],
      baseConcept: this.parent.concept,
    });
    if (problems.length > 0) return { ok: false, problems };
    this.#planned = true;
    const kept = this.request.keep.concept ? sharedConcept(plan, this.parent) : undefined;
    this.drafts.forEach((draft, index) => {
      const direction = plan.directions[index];
      if (direction === undefined) return;
      draft.label = direction.label;
      const { label, bet, concept, hierarchy } = direction;
      const summary = kept?.summary ?? bet;
      this.#update(draft, { label, summary, concept: kept?.concept ?? concept, hierarchy });
    });
    return { ok: true };
  }

  /** Checks the variant's worktree; one submit is checked at a time, so each is compared with those before it. */
  submit(number: VariantNumber): Promise<SubmitResult> {
    const result = this.#queue.then(() => this.#check(this.#draft(number)));
    this.#queue = result.catch(() => undefined);
    return result;
  }

  /**
   * Starts the agent on the run in the background; variants it leaves unsubmitted fail when it exits. An agent
   * without its own sandbox starts only with `allowUnsandboxedAgent`.
   */
  startAgent(adapter: AgentAdapter, server: ToolServer, options: StartOptions): AgentProcess {
    if (this.#agent !== undefined) throw new Error("The run's agent has already been started.");
    if (!adapter.sandboxed && options.allowUnsandboxedAgent !== true) {
      throw new Error(
        `${adapter.name} has no sandbox and can run any command as you; pass allowUnsandboxedAgent to use it.`,
      );
    }
    const { timeoutMs = DEFAULT_AGENT_TIMEOUT_MS } = options;
    const worktrees = this.drafts.map((draft) => draft.worktree.dir);
    const instruction = agentInstruction(this.request.count, options.skill, this.request.keep.concept);
    const command = adapter.command({ instruction, runDir: this.dir, worktrees, server });
    const configs = command.files.map(async (file) => {
      const location = resolveInside(this.dir, file.path);
      this.#configFiles.push(location);
      await mkdir(path.dirname(location), { recursive: true });
      await writeFile(location, file.text, { mode: 0o600 });
    });
    for (const draft of this.drafts) this.#emit({ type: "drafting", variant: draft.number });
    let agent: AgentProcess | undefined;
    let stopped = false;
    const done = Promise.all(configs)
      .then(() => {
        if (stopped) return { outcome: "exited", code: null } as const;
        agent = startAgentProcess(command, {
          cwd: this.dir,
          logFile: path.join(this.dir, LOG_FILE),
          timeoutMs,
          passEnv: adapter.passEnv,
        });
        return agent.done;
      })
      .catch((error: unknown): AgentExit => ({ outcome: "failed-to-start", reason: messageOf(error) }))
      .then(async (exit) => {
        await this.#queue.then(() => this.#failUnsubmitted(exitReason(adapter.name, exit)));
        return exit;
      });
    const stop = () => {
      stopped = true;
      agent?.stop();
    };
    this.#agent = { done, stop };
    return this.#agent;
  }

  /**
   * Stops the agent, then removes every worktree and the agent's config files, keeping the log. Accepted variants
   * keep their branches; the others lose theirs.
   */
  async close() {
    if (this.#closed) return;
    this.#closed = true;
    if (this.#agent !== undefined) {
      this.#agent.stop();
      await this.#agent.done;
    }
    await this.#queue;
    await removeDrafts(this.request.repo, this.drafts);
    await Promise.all(this.#configFiles.map((file) => rm(file, { force: true })));
  }

  async #check(draft: DraftState): Promise<SubmitResult> {
    if (this.#closed) throw new Error("The run is closed.");
    if (!this.#planned) throw new Error("Plan the variants with plan_variants before submitting one.");
    if (draft.state !== "drafting") throw new Error(`Variant ${draft.number} is already ${draft.state}.`);
    draft.attempts += 1;
    this.#emit({ type: "submitted", variant: draft.number, attempt: draft.attempts });
    const earlier = this.drafts.flatMap((other) =>
      other.facts === undefined
        ? []
        : [{ label: other.label ?? `variant ${other.number}`, facts: other.facts }],
    );
    const { request, app, base, part } = this;
    const review = await reviewDraft({ draft, request, app, base, part, earlier });
    if (!review.ok) return this.#reject(draft, review.reasons);
    await commitChanges(draft.worktree, review.files, `Variance variant ${draft.number}: ${draft.label}`);
    draft.state = "accepted";
    draft.facts = review.facts;
    this.#setStatus(draft, { state: "accepted" });
    this.#emit({ type: "accepted", variant: draft.number });
    const unread = base.layoutUnavailable ?? review.facts.layoutUnavailable;
    return unread === undefined
      ? { accepted: true }
      : { accepted: true, note: `${unreadableLayoutMessage(unread)}, so its layout wasn't checked.` };
  }

  #reject(draft: DraftState, reasons: readonly string[]): SubmitResult {
    const left = retriesLeft(draft);
    if (left === 0) {
      draft.state = "rejected";
      this.#setStatus(draft, { state: "rejected", reason: reasons.join(" ") });
    }
    this.#emit({ type: "rejected", variant: draft.number, reasons, retriesLeft: left });
    return { accepted: false, reasons, retriesLeft: left };
  }

  /** The labels or concepts of the screen's variants from earlier runs; a tree holds one screen's variants. */
  #earlier(field: "label" | "concept"): string[] {
    return this.#tree.variants.flatMap((variant) => {
      const value = variant[field];
      return value === undefined || this.drafts.some((draft) => draft.id === variant.id) ? [] : [value];
    });
  }

  /** The variant this run starts from, with its concept, bet and hierarchy when an agent planned it. */
  #startsFrom() {
    const { id, label, concept, summary, hierarchy } = this.parent;
    return {
      id,
      label: label ?? null,
      concept: concept ?? null,
      bet: summary ?? null,
      hierarchy: hierarchy ?? null,
    };
  }

  #failUnsubmitted(reason: string) {
    for (const draft of this.drafts.filter((draft) => draft.state === "drafting")) {
      draft.state = "failed";
      this.#setStatus(draft, { state: "failed", reason });
      this.#emit({ type: "failed", variant: draft.number, reason });
    }
  }

  #draft(number: VariantNumber): DraftState {
    const draft = this.drafts[number - 1];
    if (draft === undefined) throw new Error(`There is no variant ${number}.`);
    return draft;
  }

  #setStatus(draft: DraftState, status: VariantStatus) {
    this.#update(draft, { status });
  }

  #update(
    draft: DraftState,
    change: Partial<Pick<Variant, "label" | "summary" | "concept" | "hierarchy" | "status">>,
  ) {
    const variants = this.#tree.variants.map((variant) =>
      variant.id === draft.id ? { ...variant, ...change } : variant,
    );
    this.#tree = { ...this.#tree, variants };
  }

  #emit(event: RunEvent) {
    for (const listener of this.#listeners) listener(event);
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
