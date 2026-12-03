import { execFileSync } from "node:child_process";
import { chmod, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, vi } from "vitest";
import { gitIn, tempDir } from "../../../../packages/runner/tests/helpers/repo.js";

const GITHUB_URL = "https://github.com/acme/app.git";
export const PULL_URL = "https://github.com/acme/app/pull/12";

afterEach(() => {
  vi.unstubAllEnvs();
});

// Records each call's arguments on a line, tab-separated, and what `pr create` was fed; answers as `gh` would.
const STUB_GH = `#!/bin/sh
dir="$(dirname "$0")"
{ printf '%s\\t' "$@"; printf '\\n'; } >> "$dir/calls"
env > "$dir/env"
if [ -f "$dir/slow" ]; then sleep 3; fi
case "$1 $2" in
  "auth token") if [ -f "$dir/signed-out" ]; then echo "no oauth token found" >&2; exit 1; fi; echo gho_stubtoken ;;
  "pr list") cat "$dir/listed" 2>/dev/null || echo "[]" ;;
  "pr view") if [ -f "$dir/slow-view" ]; then sleep 2; fi; cat "$dir/state" 2>/dev/null || echo '{"state":"OPEN"}' ;;
  "pr create") cat > "$dir/body"; if [ -f "$dir/fail" ]; then cat "$dir/fail" >&2; exit 1; fi; cat "$dir/created" 2>/dev/null || echo "${PULL_URL}" ;;
esac
`;

/**
 * Makes `repo` look like it is on GitHub, without ever reaching it: a bare repository on this computer stands in
 * for its `origin`, already holding `main`, and a stub `gh`, first on PATH until the test ends, records each call.
 */
export async function onGithub(repo: string) {
  const remote = await tempDir();
  gitIn(remote, "init", "--quiet", "--bare");
  gitIn(repo, "remote", "add", "origin", GITHUB_URL);
  gitIn(repo, "config", `url.${remote}.insteadOf`, GITHUB_URL);
  gitIn(repo, "push", "--quiet", "origin", "main");
  const bin = await tempDir();
  await writeFile(path.join(bin, "gh"), STUB_GH);
  await chmod(path.join(bin, "gh"), 0o755);
  vi.stubEnv("PATH", `${bin}${path.delimiter}${process.env.PATH}`);
  const read = (file: string) => readFile(path.join(bin, file), "utf8").catch(() => "");
  return {
    remote,
    /** Where the stub and what it recorded are. */
    bin,
    /** Each call to `gh` so far, as its arguments. */
    calls: async () =>
      (await read("calls"))
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => line.split("\t").slice(0, -1)),
    /** The environment `gh` was last run in. */
    env: () => read("env"),
    /** The description the last `gh pr create` was given. */
    body: () => read("body"),
    /** Changes how the stub answers: `signed-out`, `slow` (it waits first), `slow-view` (only `pr view` waits), `listed` (the pull requests it lists) or `created` (the address `pr create` prints) or `fail` (what it says). */
    answer: (
      file: "signed-out" | "slow" | "slow-view" | "listed" | "state" | "created" | "fail",
      text = "",
    ) => writeFile(path.join(bin, file), text),
  };
}

/** Leaves `git` on PATH and nothing else, so `gh` isn't installed, until the test ends. */
export async function withoutGh() {
  const bin = await tempDir();
  await symlink(execFileSync("which", ["git"], { encoding: "utf8" }).trim(), path.join(bin, "git"));
  vi.stubEnv("PATH", bin);
}
