import { execFile } from "node:child_process";
import { git, pickEnv } from "@codual/variants-runner";

/** The remote Codual pushes designs to and opens pull requests on. */
export const REMOTE = "origin";
const GH_TIMEOUT_MS = 60_000;
const MAX_GH_OUTPUT_BYTES = 1024 * 1024;
// What `gh` needs to find itself, its settings, its sign-in and the way out through a proxy, and nothing else.
const GH_ENV = ["PATH", "HOME", "USER", "LANG", "TMPDIR", "SYSTEMROOT", "APPDATA", "XDG_CONFIG_HOME"];
const GH_SIGN_IN = ["GH_CONFIG_DIR", "GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "GH_ENTERPRISE_TOKEN"];
const PROXY = ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"];
// A remote's address on GitHub: its host, owner and name, as https, ssh or git@host:owner/name. One holding a
// name and password, or an SSH alias for the host, isn't read.
const GITHUB_REMOTE =
  /^(?:https:\/\/|ssh:\/\/git@|git@)(github\.com|[\w.-]+\.ghe\.com)[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;
const TOKEN = /\b(?:gh[pousr]_|github_pat_)\w+/g;
// The name and password in an address: `https://name:password@host`.
const SIGN_IN_IN_ADDRESS = /\/\/[^/@\s]+@/g;
const HIDDEN = "[hidden]";

/** `text` with anything shaped like a token, or a sign-in inside an address, hidden: safe to show. */
export const withoutSecrets = (text: string) =>
  text.replace(TOKEN, HIDDEN).replace(SIGN_IN_IN_ADDRESS, `//${HIDDEN}@`);

/** The project's place on GitHub. */
export interface GithubRepo {
  host: string;
  /** "owner/name". */
  name: string;
}

/** Whether Codual can open pull requests for the project, or why not, in a sentence. */
export type GithubStatus = { ok: true; repo: GithubRepo } | { ok: false; reason: string };

/** Why `gh` failed: it's missing, it didn't answer in time, or its last line, safe to show. */
export class GhError extends Error {
  constructor(
    message: string,
    readonly why: "missing" | "timeout" | "failed",
  ) {
    super(message);
  }
}

/** Runs GitHub's `gh` with an argument array, feeding it `input`; it never prompts, and is stopped after `timeoutMs`. */
export function gh(
  cwd: string,
  args: readonly string[],
  { input = "", timeoutMs = GH_TIMEOUT_MS } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "gh",
      [...args],
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: MAX_GH_OUTPUT_BYTES,
        env: {
          ...pickEnv([...GH_ENV, ...GH_SIGN_IN, ...PROXY]),
          GH_PROMPT_DISABLED: "1",
          GH_NO_UPDATE_NOTIFIER: "1",
        },
      },
      (error, stdout, stderr) => {
        if (error === null) return resolve(stdout);
        if ("code" in error && error.code === "ENOENT")
          return reject(new GhError("gh isn't installed.", "missing"));
        if (error.killed === true) return reject(new GhError("gh didn't answer.", "timeout"));
        const lastLine = stderr.trim().split("\n").at(-1) || "gh gave no reason.";
        reject(new GhError(withoutSecrets(lastLine), "failed"));
      },
    );
    // `gh` may exit before reading its input; its exit status decides the result.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

const GH_REASONS = {
  missing: () => "GitHub's gh command isn't installed.",
  timeout: () => "GitHub's gh command didn't answer. Try again.",
  failed: (host: string) => `GitHub's gh command isn't signed in to ${host}. Run gh auth login.`,
} as const;

/**
 * Whether the project is on GitHub for Codual: its `origin` remote is there, and `gh` is installed and signed in
 * for that host. Reads only this computer: nothing is sent to GitHub, and neither the token `gh` holds nor the
 * remote's address is ever kept or shown.
 */
export async function githubStatus(repo: string, timeoutMs?: number): Promise<GithubStatus> {
  // The address as written, never as `insteadOf` rewrites it for the network.
  const url = (await git(repo, ["config", "--get", `remote.${REMOTE}.url`]).catch(() => "")).trim();
  if (url === "") return { ok: false, reason: "This project has no origin remote." };
  const [, host, owner, name] = GITHUB_REMOTE.exec(url) ?? [];
  if (host === undefined) {
    return { ok: false, reason: "This project's origin remote isn't recognised as a GitHub address." };
  }
  try {
    await gh(repo, ["auth", "token", "--hostname", host], { ...(timeoutMs !== undefined && { timeoutMs }) });
  } catch (error) {
    return { ok: false, reason: GH_REASONS[error instanceof GhError ? error.why : "failed"](host) };
  }
  return { ok: true, repo: { host, name: `${owner}/${name}` } };
}
