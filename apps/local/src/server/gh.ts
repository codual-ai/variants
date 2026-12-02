/** Runs GitHub's `gh` command safely: a clean environment, no prompts, a time limit and an output limit. */

import { execFile } from "node:child_process";
import { pickEnv } from "@codual/variants-runner";
import { withoutSecrets } from "./secrets.js";

/** Why `gh` failed: it's missing, it didn't answer in time, or its last line, safe to show. */
export class GhError extends Error {
  constructor(
    message: string,
    readonly why: "missing" | "timeout" | "failed",
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
// Only what `gh` needs: where it is, your sign-in, and proxy settings.
const PASSED_TO_GH = [
  "PATH",
  "HOME",
  "USER",
  "LANG",
  "TMPDIR",
  "XDG_CONFIG_HOME",
  // On Windows: where system programs are, and where `gh` keeps its settings.
  "SYSTEMROOT",
  "APPDATA",
  // Your sign-in, when it comes from the environment.
  "GH_CONFIG_DIR",
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GH_HOST",
  "GH_ENTERPRISE_TOKEN",
  // Proxy settings, which some programs read in capitals and some in lower case.
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "https_proxy",
  "http_proxy",
  "no_proxy",
];
const NEVER_ASK = { GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" };

/** Why a run of `gh` ended in `error`, with `stderr`'s last line when it said something itself. */
function failureOf(error: Error & { code?: unknown; killed?: boolean }, stderr: string): GhError {
  if (error.code === "ENOENT") return new GhError("gh isn't installed.", "missing");
  if (error.killed === true) return new GhError("gh didn't answer.", "timeout");
  const lastLine = stderr.trim().split("\n").at(-1) || "gh gave no reason.";
  return new GhError(withoutSecrets(lastLine), "failed");
}

/** Runs `gh` with an argument array (never a shell), feeding it `input`; stopped after `timeoutMs`. Fails with a `GhError`. */
export function gh(
  cwd: string,
  args: readonly string[],
  { input = "", timeoutMs = TIMEOUT_MS }: { input?: string; timeoutMs?: number | undefined } = {},
): Promise<string> {
  const options = {
    cwd,
    timeout: timeoutMs,
    maxBuffer: MAX_OUTPUT_BYTES,
    env: { ...pickEnv(PASSED_TO_GH), ...NEVER_ASK },
  };
  return new Promise((resolve, reject) => {
    const child = execFile("gh", [...args], options, (error, stdout, stderr) => {
      if (error === null) resolve(stdout);
      else reject(failureOf(error, stderr));
    });
    // `gh` may exit before reading its input; its exit status decides the result.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}
