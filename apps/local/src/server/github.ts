/** Checks whether Codual can open pull requests for the project on GitHub. */

import { git } from "@codual/variants-runner";
import { GhError, gh } from "./gh.js";
import { type GithubRepo, githubAddress } from "./github-address.js";

/** The remote Codual pushes designs to and opens pull requests on. */
export const REMOTE = "origin";

/** Whether Codual can open pull requests for the project, or why not, in a sentence. */
export type GithubStatus = { ok: true; repo: GithubRepo } | { ok: false; reason: string };

const notOnGithub = (reason: string): GithubStatus => ({ ok: false, reason });

/** Why the project isn't on GitHub for Codual, when `gh` couldn't say it is signed in to `host`. */
function ghReason(error: unknown, host: string): string {
  const why = error instanceof GhError ? error.why : "failed";
  if (why === "missing") return "GitHub's gh command isn't installed.";
  if (why === "timeout") return "GitHub's gh command didn't answer. Try again.";
  return `GitHub's gh command isn't signed in to ${host}. Run gh auth login.`;
}

/**
 * Whether the project is on GitHub for Codual: its `origin` remote is there, and `gh` is installed and signed in
 * for that host. Reads only this computer: nothing is sent to GitHub, and neither the token `gh` holds nor the
 * remote's address is ever kept or shown.
 */
export async function githubStatus(repo: string, timeoutMs?: number): Promise<GithubStatus> {
  // The address as written, never as `insteadOf` rewrites it for the network.
  const address = await git(repo, ["config", "--get", `remote.${REMOTE}.url`]).catch(() => "");
  if (address.trim() === "") return notOnGithub("This project has no origin remote.");
  const found = githubAddress(address.trim());
  if (found === undefined)
    return notOnGithub("This project's origin remote isn't recognized as a GitHub address.");
  try {
    // Prints the token when signed in, which is thrown away; fails when not.
    await gh(repo, ["auth", "token", "--hostname", found.host], { timeoutMs });
  } catch (error) {
    return notOnGithub(ghReason(error, found.host));
  }
  return { ok: true, repo: found };
}
