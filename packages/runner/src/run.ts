import { rm } from "node:fs/promises";
import {
  addChild,
  type Hierarchy,
  resolveInside,
  type Tree,
  type Variant,
  type VariantStatus,
} from "@codual/variants-core";
import type { CodeSpan, ScreenFacts } from "@codual/variants-fingerprint";
import type { AgentAdapter, ToolServer } from "./adapters.js";
import { type AgentProcess, exitReason } from "./agent-process.js";
import { addDraft, type DraftState, removeDrafts, replacementOf, worktreeFolder } from "./drafts.js";
import { type AppFacts, unreadableLayoutMessage } from "./facts.js";
import { MAX_REPLACEMENTS, type Plan, planProblems, VARIANT_NUMBERS } from "./plan.js";
import {
  LATE,
  MAX_PREVIEW_WAITS,
  PREVIEW_RENDERING,
  PREVIEW_UNAVAILABLE,
  previewReview,
  sameFiles,
  within,
} from "./preview-review.js";
import { redoProblems } from "./redo.js";
import { retriesLeft, reviewDraft } from "./review.js";
import { launchAgent } from "./run-agent.js";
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
import type { FileChanges } from "./worktree-changes.js";
import { commitChanges } from "./worktrees.js";

/** A variant's submit that passed the checks, not yet accepted. */
interface Passed {
  files: FileChanges;
  facts: ScreenFacts;
  label: string;
  hierarchy: Hierarchy;
}

/** One ask answered by the agent: `count` variants, each on its own branch and worktree, checked as submitted. */
export class Run {
  #tree: Tree;
  #queue: Promise<unknown> = Promise.resolve();
  readonly #submitting = new Map<VariantNumber, Promise<unknown>>();
  #agent: AgentProcess | undefined;
  #closed = false;
  #replacements = 0;
  #reply: string | undefined;
  readonly #created = Date.now();
  #deadline: NodeJS.Timeout | undefined;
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

  private constructor(
    setup: RunSetup,
    private readonly preview: RunOptions["preview"],
  ) {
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
    return new Run(await setUpRun(input, options), options.preview);
  }

  get tree(): Tree {
    return this.#tree;
  }

  /** What the agent said instead of designing; undefined when it designs. */
  get reply(): string | undefined {
    return this.#reply;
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

  /** Ends a run whose ask holds nothing to design from, with the agent's reply; only a worded ask, before its plan. */
  replyToAsk(reply: string) {
    this.#refuseOnceReplied();
    const { mode, references = [] } = this.request;
    if (mode === "redo" || mode === "fix") throw new Error(`A ${mode} is always designed; plan it instead.`);
    if (references.length > 0) throw new Error("The ask has references to design from; plan the variants.");
    if (this.drafts.some((draft) => draft.direction !== undefined))
      throw new Error("The variants are already planned, so write and submit them.");
    this.#reply = reply;
    this.#agent?.stop();
  }

  /**
   * Takes the agent's `count` directions if they differ enough and respect Keep; they can change until a submit.
   * After that, it takes the one direction of the replacement it names, new against every direction so far.
   */
  plan(plan: Plan): PlanResult {
    this.#refuseOnceReplied();
    const open = draftsToPlan(this.drafts, plan.variant);
    const planned = this.drafts
      .filter((draft) => !open.includes(draft))
      .flatMap((draft) => draft.direction ?? []);
    const taken = (field: "label" | "concept") => [
      ...this.#earlier(field),
      ...planned.map((each) => each[field]),
    ];
    // A refine or a redo keeps the concept of the variant it starts from, so only an explore must find new ones.
    const isExplore = this.request.mode === "explore";
    const problems = planProblems(plan, {
      ...this.request,
      count: open.length,
      earlierLabels: taken("label"),
      earlierConcepts: isExplore ? taken("concept") : [],
      baseConcept: this.parent.concept ?? planned[0]?.concept,
      baseBet: this.parent.summary,
      planned: isExplore ? planned : [],
      replaced: isExplore ? [] : planned,
    });
    if (this.request.mode === "redo")
      problems.push(...plan.directions.flatMap((each) => redoProblems(each, this.parent.hierarchy)));
    // A fix keeps the design it fixes, so its plan only names that design again and is never turned down.
    if (problems.length > 0 && this.request.mode !== "fix") return { ok: false, problems };
    open.forEach((draft, index) => {
      const direction = plan.directions[index];
      if (direction === undefined) return;
      draft.direction = direction;
      const { label, bet, concept, hierarchy } = direction;
      this.#update(draft, { label, summary: bet, concept, hierarchy });
    });
    return { ok: true };
  }

  /**
   * Checks the variant's worktree; one submit is checked at a time, so each is compared with those before it. The
   * first time it passes, its preview goes back to the agent instead, drawn outside that queue. A preview not ready
   * in time asks the agent to submit again; with none at all, it is checked again and accepted. Once accepted, its
   * `note` is its why; without one, its bet stays.
   */
  submit(number: VariantNumber, note?: string): Promise<SubmitResult> {
    // A variant's submits take turns, so one waiting on its preview can't overlap the next.
    const result = (this.#submitting.get(number) ?? Promise.resolve()).then(() => {
      this.#draft(number).note = note;
      return this.#submit(number);
    });
    this.#submitting.set(
      number,
      result.catch(() => undefined),
    );
    return result;
  }

  async #submit(number: VariantNumber): Promise<SubmitResult> {
    const checked = await this.#queued(async () => {
      const { preview } = this;
      const draft = this.#draft(number);
      const passed = await this.#check(draft);
      if (!("files" in passed)) return passed;
      if (preview === undefined || draft.reviewed === true) return this.#accept(draft, passed);
      return { draft, passed, preview };
    });
    if (!("passed" in checked)) return checked;
    const { draft, passed, preview } = checked;
    if (draft.drawing === undefined || !sameFiles(draft.drawing.files, passed.files))
      draft.drawing = {
        files: passed.files,
        preview: preview(passed.files).catch(() => undefined),
        waits: 0,
      };
    const drawing = draft.drawing;
    drawing.waits += 1;
    const drawn = await within(drawing.preview);
    if (drawn !== LATE && drawn !== undefined) {
      draft.reviewed = true;
      draft.looks = (draft.looks ?? 0) + 1;
      return previewReview(drawn, passed.hierarchy);
    }
    if (drawn === LATE && drawing.waits < MAX_PREVIEW_WAITS) {
      draft.looks = (draft.looks ?? 0) + 1;
      return { accepted: false, note: PREVIEW_RENDERING };
    }
    return this.#queued(async () => {
      const again = await this.#check(draft, { recheck: true });
      return "files" in again ? this.#accept(draft, again, PREVIEW_UNAVAILABLE) : again;
    });
  }

  #queued<T>(call: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(call);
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
    const instruction = agentInstruction(this.request, options.skill);
    for (const draft of this.drafts) this.#emit({ type: "drafting", variant: draft.number });
    const agent = launchAgent({
      adapter,
      job: { instruction, runDir: this.dir, worktrees, server },
      timeoutMs,
      configFiles: this.#configFiles,
    });
    const done = agent.done.then(async (exit) => {
      await this.#queue.then(() => this.#failUnsubmitted(exitReason(adapter.name, exit)));
      return exit;
    });
    const stop = agent.stop;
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
    clearTimeout(this.#deadline);
    if (this.#agent !== undefined) {
      this.#agent.stop();
      await this.#agent.done;
    }
    await this.#queue;
    await removeDrafts(this.request.repo, this.drafts);
    await Promise.all(this.#configFiles.map((file) => rm(file, { force: true })));
  }

  /** The variant's checked files and facts, or its rejection; a recheck, after a preview, isn't a new try. */
  async #check(draft: DraftState, { recheck = false } = {}): Promise<SubmitResult | Passed> {
    if (this.#closed) throw new Error("The run is closed.");
    if (draft.direction === undefined)
      throw new Error(`Plan variant ${draft.number} with plan_variants first.`);
    if (draft.state !== "drafting") throw new Error(`Variant ${draft.number} is already ${draft.state}.`);
    if (!recheck) {
      draft.attempts += 1;
      this.#emit({ type: "submitted", variant: draft.number, attempt: draft.attempts });
    }
    const earlier = this.drafts.flatMap((other) =>
      other.facts === undefined
        ? []
        : [{ label: other.direction?.label ?? `variant ${other.number}`, facts: other.facts }],
    );
    const { request, app, base, part } = this;
    const review = await reviewDraft({ draft, request, app, base, part, earlier });
    if (!review.ok) return await this.#reject(draft, review.reasons);
    const { label, hierarchy } = draft.direction;
    return { files: review.files, facts: review.facts, label, hierarchy };
  }

  async #accept(draft: DraftState, passed: Passed, note?: string): Promise<SubmitResult> {
    await commitChanges(draft.worktree, passed.files, `Codual variant ${draft.number}: ${passed.label}`);
    draft.state = "accepted";
    draft.facts = passed.facts;
    if (draft.note !== undefined) this.#update(draft, { summary: draft.note });
    this.#setStatus(draft, { state: "accepted" });
    this.#emit({ type: "accepted", variant: draft.number });
    const unread = this.base.layoutUnavailable ?? passed.facts.layoutUnavailable;
    const notes = [
      ...(unread === undefined ? [] : [`${unreadableLayoutMessage(unread)}, so its layout wasn't checked.`]),
      ...(note === undefined ? [] : [note]),
    ];
    return notes.length === 0 ? { accepted: true } : { accepted: true, note: notes.join(" ") };
  }

  async #reject(draft: DraftState, reasons: readonly string[]): Promise<SubmitResult> {
    const left = retriesLeft(draft);
    if (left === 0) {
      draft.state = "rejected";
      this.#setStatus(draft, { state: "rejected", reason: reasons.join(" ") });
    }
    this.#emit({ type: "rejected", variant: draft.number, reasons, retriesLeft: left });
    const result = { accepted: false, reasons, retriesLeft: left } as const;
    const canReplace = this.#replacements < MAX_REPLACEMENTS && this.#budgetLeft() > 0;
    if (left > 0 || !canReplace) return result;
    return { ...result, replacement: await this.#replace(draft) };
  }

  /** Adds a fresh variant in place of one rejected for good, for the agent to plan, write and submit. */
  async #replace(rejected: DraftState) {
    this.#replacements += 1;
    // Once a replacement starts, the agent stops when the budget runs out, so an ask with one ends on time.
    this.#deadline ??= setTimeout(() => this.#agent?.stop(), this.#budgetLeft()).unref();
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
    return replacementOf(rejected.number, number, this.request);
  }

  /** The agent can still call tools for a moment while it's being stopped. */
  #refuseOnceReplied() {
    if (this.#reply !== undefined) throw new Error("You replied to the ask, so this run is over. Stop now.");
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

  #budgetLeft() {
    return REPLACEMENT_BUDGET_MS - (Date.now() - this.#created);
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
