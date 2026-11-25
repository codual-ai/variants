import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { addChild, resolveInside, type Tree, type Variant, type VariantStatus } from "@variance/core";
import type { CodeSpan, ScreenFacts } from "@variance/fingerprint";
import type { AgentAdapter, ToolServer } from "./adapters.js";
import { type AgentExit, type AgentProcess, exitReason, startAgentProcess } from "./agent-process.js";
import { addDraft, type DraftState, removeDrafts, replacementOf, worktreeFolder } from "./drafts.js";
import { type AppFacts, unreadableLayoutMessage } from "./facts.js";
import { MAX_REPLACEMENTS, type Plan, planProblems, VARIANT_NUMBERS } from "./plan.js";
import { retriesLeft, reviewDraft } from "./review.js";
import { draftsToPlan, earlierOf, runContext } from "./run-context.js";
import {
  agentInstruction,
  DEFAULT_AGENT_TIMEOUT_MS,
  type PlanResult,
  REPLACEMENT_BUDGET_MS,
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
  #queue: Promise<unknown> = Promise.resolve();
  #agent: AgentProcess | undefined;
  #closed = false;
  #replacements = 0;
  readonly #created = Date.now();
  readonly #configFiles: string[] = [];
  readonly #listeners = new Set<(event: RunEvent) => void>();

  readonly id: string;
  readonly dir: string;
  readonly request: RunRequest;
  private readonly drafts: DraftState[];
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

  /** What the agent needs to draft, as `get_context` returns it. */
  context() {
    const { request, app, drafts, parent, examples } = this;
    return runContext({ request, app, tree: this.#tree, drafts, parent, examples });
  }

  /**
   * Takes the agent's `count` directions if they differ enough and respect Keep; they can change until a submit.
   * After that, it takes the one direction of the replacement it names, new against every direction so far.
   */
  plan(plan: Plan): PlanResult {
    const open = draftsToPlan(this.drafts, plan.variant);
    const planned = this.drafts
      .filter((draft) => !open.includes(draft))
      .flatMap((draft) => draft.direction ?? []);
    const taken = (field: "label" | "concept") => [
      ...this.#earlier(field),
      ...planned.map((each) => each[field]),
    ];
    // A refine keeps the concept and change of the variant it refines, so only an explore must find new ones.
    const isExplore = this.request.mode === "explore";
    const problems = planProblems(plan, {
      ...this.request,
      count: open.length,
      earlierLabels: taken("label"),
      earlierConcepts: isExplore ? taken("concept") : [],
      baseConcept: this.parent.concept ?? planned[0]?.concept,
      baseBet: this.parent.summary,
      planned: isExplore ? planned : [],
    });
    if (problems.length > 0) return { ok: false, problems };
    open.forEach((draft, index) => {
      const direction = plan.directions[index];
      if (direction === undefined) return;
      draft.direction = direction;
      const { label, bet, concept, hierarchy } = direction;
      this.#update(draft, { label, summary: bet, concept, hierarchy });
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
    // Replacements' folders too, which the run adds only when a variant is rejected for good.
    const numbers = VARIANT_NUMBERS.slice(0, this.request.count + MAX_REPLACEMENTS);
    const worktrees = numbers.map((number) => resolveInside(this.dir, worktreeFolder(number)));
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
    if (draft.direction === undefined)
      throw new Error(`Plan variant ${draft.number} with plan_variants first.`);
    if (draft.state !== "drafting") throw new Error(`Variant ${draft.number} is already ${draft.state}.`);
    draft.attempts += 1;
    this.#emit({ type: "submitted", variant: draft.number, attempt: draft.attempts });
    const earlier = this.drafts.flatMap((other) =>
      other.facts === undefined
        ? []
        : [{ label: other.direction?.label ?? `variant ${other.number}`, facts: other.facts }],
    );
    const { request, app, base, part } = this;
    const review = await reviewDraft({ draft, request, app, base, part, earlier });
    if (!review.ok) return await this.#reject(draft, review.reasons);
    await commitChanges(
      draft.worktree,
      review.files,
      `Variance variant ${draft.number}: ${draft.direction.label}`,
    );
    draft.state = "accepted";
    draft.facts = review.facts;
    this.#setStatus(draft, { state: "accepted" });
    this.#emit({ type: "accepted", variant: draft.number });
    const unread = base.layoutUnavailable ?? review.facts.layoutUnavailable;
    return unread === undefined
      ? { accepted: true }
      : { accepted: true, note: `${unreadableLayoutMessage(unread)}, so its layout wasn't checked.` };
  }

  async #reject(draft: DraftState, reasons: readonly string[]): Promise<SubmitResult> {
    const left = retriesLeft(draft);
    if (left === 0) {
      draft.state = "rejected";
      this.#setStatus(draft, { state: "rejected", reason: reasons.join(" ") });
    }
    this.#emit({ type: "rejected", variant: draft.number, reasons, retriesLeft: left });
    const result = { accepted: false, reasons, retriesLeft: left } as const;
    const isOver =
      this.#replacements === MAX_REPLACEMENTS || Date.now() - this.#created > REPLACEMENT_BUDGET_MS;
    if (left > 0 || isOver) return result;
    return { ...result, replacement: await this.#replace(draft) };
  }

  /** Adds a fresh variant in place of one rejected for good, for the agent to plan, write and submit. */
  async #replace(rejected: DraftState) {
    this.#replacements += 1;
    const number = VARIANT_NUMBERS[this.drafts.length];
    if (number === undefined) throw new Error("The run has no variant numbers left.");
    const draft = await addDraft({ ...this.request, id: this.id, dir: this.dir }, number);
    this.drafts.push(draft);
    const { id, branch } = draft;
    const status = { state: "drafting" } as const;
    this.#tree = addChild(this.#tree, this.parent.id, {
      id,
      branch,
      platforms: [this.request.platform],
      status,
    });
    this.#emit({ type: "replacing", variant: number, replaces: rejected.number });
    return replacementOf(rejected.number, number);
  }

  #earlier(field: "label" | "concept"): string[] {
    return earlierOf(this.#tree, this.drafts, field);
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
