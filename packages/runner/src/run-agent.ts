import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveInside } from "@codual/variants-core";
import type { AgentAdapter, AgentJob } from "./adapters.js";
import { type AgentExit, type AgentProcess, startAgentProcess } from "./agent-process.js";

const LOG_FILE = "agent.log";

export interface AgentLaunch {
  adapter: AgentAdapter;
  job: AgentJob;
  timeoutMs: number;
  /** Where the config files it writes are listed, for the run to remove on close. */
  configFiles: string[];
}

/** Writes the agent's config files, then starts it in the run folder; settles with how it exited. */
export function launchAgent({ adapter, job, timeoutMs, configFiles }: AgentLaunch): AgentProcess {
  const command = adapter.command(job);
  const configs = command.files.map(async (file) => {
    const location = resolveInside(job.runDir, file.path);
    configFiles.push(location);
    await mkdir(path.dirname(location), { recursive: true });
    await writeFile(location, file.text, { mode: 0o600 });
  });
  let agent: AgentProcess | undefined;
  let stopped = false;
  const done = Promise.all(configs)
    .then((): Promise<AgentExit> => {
      if (stopped) return Promise.resolve({ outcome: "exited", code: null });
      const logFile = path.join(job.runDir, LOG_FILE);
      agent = startAgentProcess(command, { cwd: job.runDir, logFile, timeoutMs, passEnv: adapter.passEnv });
      return agent.done;
    })
    .catch((error: unknown): AgentExit => ({ outcome: "failed-to-start", reason: messageOf(error) }));
  const stop = () => {
    stopped = true;
    agent?.stop();
  };
  return { done, stop };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
