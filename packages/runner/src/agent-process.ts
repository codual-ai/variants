import { spawn } from "node:child_process";
import { createWriteStream, type WriteStream } from "node:fs";
import type { Readable } from "node:stream";
import type { AgentCommand } from "./adapters.js";
import { pickEnv } from "./git.js";

/** Past this much output the log stops growing, so a chatty agent can't fill the disk. */
export const MAX_LOG_BYTES = 8 * 1024 * 1024;
/** How long a stopped agent gets to exit before it is killed outright. */
const STOP_GRACE_MS = 5_000;
// What any agent needs to find its tools, its login and a temporary folder.
const BASE_ENV = ["PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "TERM", "SYSTEMROOT"];

/** The environment an agent runs with: the basics, plus the variables `passEnv` names. */
export function agentEnv(passEnv: readonly string[]): Record<string, string> {
  const prefixes = passEnv.filter((name) => name.endsWith("_"));
  const names = Object.keys(process.env).filter((name) => prefixes.some((prefix) => name.startsWith(prefix)));
  return pickEnv([...BASE_ENV, ...passEnv.filter((name) => !name.endsWith("_")), ...names]);
}

const GROUP_GONE: ReadonlySet<string> = new Set(["ESRCH", "EPERM"]);
const TRUNCATED_NOTE = "\n[Codual: the log reached its size limit; later output was dropped.]\n";

export type AgentExit =
  | { outcome: "exited"; code: number | null }
  | { outcome: "timed-out" }
  | { outcome: "failed-to-start"; reason: string };

export interface AgentProcess {
  done: Promise<AgentExit>;
  /** Stops the agent and everything it started, and nothing else. */
  stop(): void;
}

export interface AgentProcessOptions {
  cwd: string;
  /** Inherited variables the agent may see beyond the basics: exact names, or prefixes ending in `_`. */
  passEnv: readonly string[];
  logFile: string;
  /** Where the agent's standard output goes instead of the log, written in full before `done` settles. */
  stdoutFile?: string;
  timeoutMs: number;
}

/**
 * Starts the agent in the background without a shell, logging its output to `logFile` and stopping it after
 * `timeoutMs`. It runs in its own process group, so stopping it also stops the servers and tools it started.
 */
export function startAgentProcess(command: AgentCommand, options: AgentProcessOptions): AgentProcess {
  const log = createWriteStream(options.logFile, { flags: "a", mode: 0o600 });
  const out = options.stdoutFile === undefined ? log : createWriteStream(options.stdoutFile, { mode: 0o600 });
  const child = spawn(command.file, [...command.args], {
    cwd: options.cwd,
    env: { ...agentEnv(options.passEnv), ...command.env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    shell: false,
  });
  let logged = 0;
  const record = (stream: Readable, to: WriteStream) =>
    stream.on("data", (chunk: Buffer) => {
      if (logged >= MAX_LOG_BYTES) return;
      const room = MAX_LOG_BYTES - logged;
      logged += chunk.length;
      to.write(
        chunk.length > room ? Buffer.concat([chunk.subarray(0, room), Buffer.from(TRUNCATED_NOTE)]) : chunk,
      );
    });
  record(child.stdout, out);
  record(child.stderr, log);

  let timedOut = false;
  const isRunning = () => child.exitCode === null && child.signalCode === null;
  const signalGroup = (signal: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      // ESRCH: the group is gone. EPERM: macOS reports it for a group left with only exited processes.
      if (!(error instanceof Error && "code" in error && GROUP_GONE.has(String(error.code)))) throw error;
    }
  };
  const stop = () => {
    if (!isRunning()) return;
    signalGroup("SIGTERM");
    // Only while the agent itself is alive does its group id still belong to it.
    setTimeout(() => isRunning() && signalGroup("SIGKILL"), STOP_GRACE_MS).unref();
  };
  const timer = setTimeout(() => {
    timedOut = true;
    stop();
  }, options.timeoutMs);

  child.once("close", () => {
    log.end();
    if (out !== log) out.end();
  });
  const written = new Promise<void>((resolve) => (out === log ? resolve() : out.once("close", resolve)));
  const done = new Promise<AgentExit>((resolve) => {
    child.once("error", (error) => resolve({ outcome: "failed-to-start", reason: error.message }));
    child.once("exit", (code) => {
      resolve(timedOut ? { outcome: "timed-out" } : { outcome: "exited", code });
      // Anything the agent left running is ours to stop, and must not keep writing after the run moves on.
      signalGroup("SIGKILL");
    });
  })
    .then(async (exit) => {
      if (exit.outcome !== "failed-to-start") await written;
      return exit;
    })
    .finally(() => clearTimeout(timer));
  return { done, stop };
}

/** Why the variants an agent left unsubmitted failed, from how it exited. */
export function exitReason(agent: string, exit: AgentExit): string {
  if (exit.outcome === "timed-out") return `${agent} ran out of time on this variant.`;
  if (exit.outcome === "failed-to-start") return `${agent} couldn't start (${exit.reason}). Is it installed?`;
  return `${agent} stopped before finishing this variant.`;
}
