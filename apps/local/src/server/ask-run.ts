import type { Selection, Variant } from "@codual/variants-core";
import { type ServedRun, serveRun } from "@codual/variants-mcp";
import {
  type AgentAdapter,
  patternLibrary,
  Run,
  type RunEvent,
  type RunOptions,
  type RunRequest,
} from "@codual/variants-runner";

/** One ask being answered: its run's variants and events, until the agent is done. */
export interface AskRun {
  readonly id: string;
  /** What the run asks about: the whole screen when the part asked about is no longer in it. */
  readonly selection: Selection;
  /** The run's own variants, as they now stand. */
  readonly variants: readonly Variant[];
  /** What the agent said instead of designing; undefined when it designs. */
  readonly reply: string | undefined;
  subscribe(listener: (event: RunEvent) => void): () => void;
  /** Settles once the agent has exited and every variant it left unsubmitted has failed. */
  readonly done: Promise<void>;
  /** Stops the agent, then removes the run's worktrees and its tools server. */
  close(): Promise<void>;
}

export type StartRun = (request: RunRequest, options: RunOptions) => Promise<AskRun>;

export interface AgentChoice {
  adapter: AgentAdapter;
  /** Lets an agent without a sandbox (Cursor) start; the user opted in on the command line. */
  allowUnsandboxedAgent: boolean;
  /** The Codual Variants skill's text, which the agent starts with. */
  skill: string;
  /** The `variants` command's version, which the run's tools server reports to the agent. */
  version: string;
}

/** Starts runs the real way: a runner `Run` with Codual's pattern library, its MCP tools on a local port, and the chosen agent in the background. */
export function agentRuns({ adapter, allowUnsandboxedAgent, skill, version }: AgentChoice): StartRun {
  return async (request, options) => {
    const run = await Run.create(request, { concepts: patternLibrary, ...options });
    let tools: ServedRun | undefined;
    try {
      tools = await serveRun(run, version);
      const served = tools;
      const agent = run.startAgent(adapter, served.server, { allowUnsandboxedAgent, skill });
      return {
        id: run.id,
        selection: run.request.selection,
        get variants() {
          return run.variants;
        },
        get reply() {
          return run.reply;
        },
        subscribe: (listener) => run.subscribe(listener),
        done: agent.done.then(() => undefined),
        close: async () => {
          await run.close();
          await served.close();
        },
      };
    } catch (error) {
      await run.close();
      await tools?.close();
      throw error;
    }
  };
}
