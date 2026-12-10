import { type ExecFileException, execFile } from "node:child_process";
import type { AgentAdapter, ReadyCheck } from "./adapters.js";
import { agentEnv } from "./agent-process.js";

/** Past this, the check tells nothing: a slow answer shouldn't stop Codual from starting. */
const CHECK_TIMEOUT_MS = 15_000;

/** Whether the agent can answer an ask: installed and, where it can tell, signed in. */
export type AgentReadiness = { kind: "ready" } | { kind: "not-installed" } | { kind: "signed-out" };

interface CheckResult {
  error: ExecFileException | null;
  output: string;
}

/**
 * Runs the agent's ready check with the environment the agent itself runs with, so its answer holds for the runs.
 * Only a missing command or the check's own signed-out words count against it: a check that runs out of time or
 * fails some other way tells nothing, and the runs then say what went wrong.
 */
export async function checkAgent(
  { readyCheck, passEnv }: AgentAdapter,
  { timeoutMs = CHECK_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<AgentReadiness> {
  const env = agentEnv(passEnv);
  const { error, output } = await runCheck(readyCheck, env, timeoutMs);
  if (error?.code === "ENOENT") return { kind: "not-installed" };
  // Only an exit with an error code is the check's answer; one stopped on its timeout or by too much output isn't.
  const exitedWithError = typeof error?.code === "number" && !error.killed;
  const saysSignedOut = exitedWithError && (readyCheck.signedOut?.test(output) ?? false);
  const hasKey = readyCheck.keyVariables?.some((name) => (env[name] ?? "").trim() !== "") ?? false;
  return saysSignedOut && !hasKey ? { kind: "signed-out" } : { kind: "ready" };
}

function runCheck(
  { file, args }: ReadyCheck,
  env: Record<string, string>,
  timeoutMs: number,
): Promise<CheckResult> {
  return new Promise((resolve) => {
    // SIGKILL, so a check that ignores SIGTERM can't hold up starting.
    execFile(file, args, { env, timeout: timeoutMs, killSignal: "SIGKILL" }, (error, stdout, stderr) =>
      resolve({ error, output: `${stdout}\n${stderr}` }),
    );
  });
}

/** What to tell the user when the agent isn't ready, by the agent's name as people know it. */
export function notReadyMessage(
  label: string,
  adapter: AgentAdapter,
  readiness: AgentReadiness,
): string | undefined {
  if (readiness.kind === "not-installed")
    return `${label} isn't installed, or isn't on your PATH. Install it, then run variants again.`;
  if (readiness.kind === "signed-out")
    return `${label} isn't signed in. Run ${adapter.readyCheck.signIn}, then run variants again.`;
  return undefined;
}
