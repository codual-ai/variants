import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { AgentAdapter, AgentCommand } from "./adapters.js";
import { startAgentProcess } from "./agent-process.js";

/** How the agent is asked one question. */
export interface OneOffOptions {
  adapter: AgentAdapter;
  /** Where the question's own empty folder goes, outside the project. */
  workDir: string;
  /** Stops the agent, as when the user cancels. */
  signal?: AbortSignal;
  /** The agent is stopped past this. */
  timeoutMs?: number;
}

/** Runs the agent on one question, in an empty folder removed after: its answer, or undefined when it gave none. */
export async function askOnce(
  command: Omit<AgentCommand, "files">,
  { adapter, workDir, signal, timeoutMs }: OneOffOptions & { timeoutMs: number },
): Promise<string | undefined> {
  await mkdir(workDir, { recursive: true });
  const dir = await mkdtemp(path.join(workDir, "ask-"));
  try {
    const answer = path.join(dir, "answer.txt");
    const agent = startAgentProcess(
      { ...command, files: [] },
      {
        cwd: dir,
        passEnv: adapter.passEnv,
        logFile: path.join(dir, "agent.log"),
        stdoutFile: answer,
        timeoutMs,
      },
    );
    if (signal?.aborted) agent.stop();
    signal?.addEventListener("abort", agent.stop);
    const exit = await agent.done.finally(() => signal?.removeEventListener("abort", agent.stop));
    return exit.outcome === "exited" && exit.code === 0 ? await readFile(answer, "utf8") : undefined;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
