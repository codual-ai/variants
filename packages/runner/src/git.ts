import { execFile } from "node:child_process";

const GIT_TIMEOUT_MS = 60_000;
const MAX_GIT_OUTPUT_BYTES = 16 * 1024 * 1024;

// No config can make git run a program: no fsmonitor, hooks, external diff or pager, and commits never wait on a
// signing key. These override any config file, including one an agent planted.
const SAFE_CONFIG = [
  "-c",
  "core.fsmonitor=false",
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "diff.external=",
  "-c",
  "core.pager=cat",
  "-c",
  "commit.gpgSign=false",
];

// Only these reach git; every inherited GIT_* variable (GIT_DIR, GIT_CONFIG_*, GIT_EXEC_PATH...) is dropped.
const PASSED_ENV = ["PATH", "HOME", "USER", "LANG", "LC_ALL", "TMPDIR", "SYSTEMROOT"];

/** The environment variables in `names` that are set, and nothing else. */
export function pickEnv(names: readonly string[]): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const name of names) {
    const value = process.env[name];
    if (value !== undefined) picked[name] = value;
  }
  return picked;
}

/** Reads paths after `--` as exact names, so `app/post/[id].tsx` isn't taken for a pattern. */
export const LITERAL = "--literal-pathspecs";

/**
 * Runs git with an argument array (never a shell), feeding it `input`, and returns its standard output. `cwd` must be
 * a folder Codual trusts; for a variant's worktree, use `worktreeGit`.
 */
export function git(cwd: string, args: readonly string[], input = ""): Promise<string> {
  return run(cwd, args, input, {});
}

/** As `git`, with `indexFile` as the index, so the checkout's own index and files are never read or written. */
export function gitWithIndex(
  indexFile: string,
  cwd: string,
  args: readonly string[],
  input = "",
): Promise<string> {
  // Unsplit, so git writes this index as one file and leaves none of its parts in the repository.
  return run(cwd, ["-c", "core.splitIndex=false", ...args], input, { GIT_INDEX_FILE: indexFile });
}

function run(
  cwd: string,
  args: readonly string[],
  input: string,
  env: Readonly<Record<string, string>>,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "git",
      [...SAFE_CONFIG, ...args],
      {
        cwd,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: MAX_GIT_OUTPUT_BYTES,
        env: { ...pickEnv(PASSED_ENV), GIT_TERMINAL_PROMPT: "0", ...env },
      },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout);
        else
          reject(
            new Error(`git ${commandName(args)} failed: ${stderr.trim() || error.message}`, { cause: error }),
          );
      },
    );
    // Git may exit before reading its input; its exit status, not the closed pipe, decides the result.
    child.stdin?.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") reject(error);
    });
    child.stdin?.end(input);
  });
}

// The first argument that isn't an option or a `-c` setting names the git command.
const commandName = (args: readonly string[]) =>
  args.find((arg) => !arg.startsWith("-") && !arg.includes("="));
