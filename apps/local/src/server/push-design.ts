/** Pushes a design's branch to GitHub, alone, after checking that nothing else would go with it. */

import { git, gitOverNetwork } from "@codual/variants-runner";
import { REMOTE } from "./github.js";
import { withoutSecrets } from "./secrets.js";

/** The line that says why git failed: its last `fatal:` or `error:` line, as a line after it can mislead. */
function readFailureLine(text: string): string {
  const lines = text.trim().split("\n");
  const failure = lines.findLast((line) => line.startsWith("fatal:") || line.startsWith("error:"));
  return failure ?? lines.at(-1) ?? "";
}

// What git says, in lower case, when the remote turns it down, and what that means: the first that fits.
const REMOTE_REFUSALS: readonly { said: readonly string[]; means: string }[] = [
  {
    said: ["protected branch", "gh006", "gh013"],
    means: "GitHub protects branches named like this one, so it wasn't pushed.",
  },
  {
    said: ["rejected", "non-fast-forward"],
    means: "GitHub already has a different branch with this name, so it wasn't pushed.",
  },
  {
    said: [
      "authentication failed",
      "invalid credentials",
      "could not read username",
      "publickey",
      "terminal prompts disabled",
    ],
    means:
      "GitHub didn't accept git's sign-in. Check that git can push to this project from a terminal, then try again.",
  },
  {
    said: ["permission", "denied", "403", "not authorized"],
    means: "You don't have permission to push to this project on GitHub.",
  },
  {
    said: [
      "could not resolve",
      "unable to access",
      "failed to connect",
      "timed out",
      "connection",
      "network",
    ],
    means: "Codual couldn't reach GitHub. Check your connection, then try again.",
  },
];

/** Why the remote turned git down, in a sentence with nothing secret in it. */
export function remoteRefusal(error: unknown): Error {
  const original = error instanceof Error ? error.message : String(error);
  const said = original.toLowerCase();
  const known = REMOTE_REFUSALS.find((refusal) => refusal.said.some((words) => said.includes(words)));
  return new Error(known?.means ?? `GitHub said: ${withoutSecrets(readFailureLine(original))}`);
}

/** Runs git against the remote, failing with why in a sentence. */
function overNetwork(repo: string, args: readonly string[]): Promise<string> {
  return gitOverNetwork(repo, args).catch((error: unknown) => {
    throw remoteRefusal(error);
  });
}

/** Whether pushes to the remote go to another address than fetches come from, which Codual won't second-guess. */
async function pushesElsewhere(repo: string): Promise<boolean> {
  const read = (key: string) => git(repo, ["config", "--get-all", `remote.${REMOTE}.${key}`]).catch(() => "");
  const [fetched, pushed] = await Promise.all([read("url"), read("pushurl")]);
  return pushed.trim() !== "" && pushed.trim() !== fetched.trim();
}

/** Whether the remote has `branch`, asked of the remote itself. */
async function isOnRemote(repo: string, branch: string): Promise<boolean> {
  const heads = await overNetwork(repo, ["ls-remote", "--heads", REMOTE, `refs/heads/${branch}`]);
  return heads.trim() !== "";
}

/** How many commits `ref`, a branch or `HEAD`, has that the remote, as last fetched or pushed, doesn't, leaving out `alsoNot`. */
async function unpushedCount(repo: string, ref: string, alsoNot: readonly string[] = []): Promise<number> {
  const counted = ["rev-list", "--count", ref, "--not", `--remotes=${REMOTE}`, ...alsoNot];
  return Number((await git(repo, counted)).trim());
}

/** Refuses, with why in a sentence, when Codual shouldn't push for the project, or `base` isn't on GitHub yet. */
export async function checkRemote(repo: string, base: string): Promise<void> {
  if (await pushesElsewhere(repo)) {
    throw new Error(
      "This project pushes to another address than it fetches from, so Codual won't push for you.",
    );
  }
  if (!(await isOnRemote(repo, base))) {
    throw new Error(`${base} isn't on GitHub yet. Push it, then create the pull request again.`);
  }
}

/** Why a design can't be pushed while commits that aren't its own would go along. */
const explainUnpushedWork = (base: string) => `Push ${base} first: it has commits GitHub doesn't have yet.`;

/**
 * Refuses when the commit that is checked out isn't on GitHub yet: a design saved from it now would take those
 * commits along. Asked before saving, so a refusal leaves no branch behind.
 */
export async function checkHeadIsPushed(repo: string, base: string): Promise<void> {
  if ((await unpushedCount(repo, "HEAD")) > 0) throw new Error(explainUnpushedWork(base));
}

/**
 * Refuses when pushing the design's branch would publish commits that aren't its own: unpushed ones that another
 * local branch has too.
 */
export async function checkOnlyDesignIsNew(repo: string, branch: string, base: string): Promise<void> {
  // Every other local branch; to `--branches`, the excluded name is given without `refs/heads/`.
  const otherBranches = [`--exclude=${branch}`, "--branches"];
  const own = await unpushedCount(repo, branch, otherBranches);
  if ((await unpushedCount(repo, branch)) > own) throw new Error(explainUnpushedWork(base));
}

/** Pushes the design's branch, and nothing else, to a branch of the same name: no tag, whatever git is set to, never forced. */
export async function pushDesign(repo: string, branch: string): Promise<void> {
  const ref = `refs/heads/${branch}`;
  const nothingElse = ["--no-tags", "--no-follow-tags", "--no-recurse-submodules"];
  await overNetwork(repo, ["push", ...nothingElse, REMOTE, `${ref}:${ref}`]);
}
