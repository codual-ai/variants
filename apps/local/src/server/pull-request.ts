/** Opens a pull request on GitHub for a design, or finds the open one its branch already has. */

import { readPullRequestNumber } from "@codual/variants-core";
import { z } from "zod";
import { pullRequestSchema } from "../api.js";
import { commitPictures, type PictureFiles } from "./design-pictures.js";
import { GhError, gh } from "./gh.js";
import type { GithubRepo } from "./github-address.js";
import { messageOf } from "./message-of.js";
import { bodyOf, type DesignStory, titleOf } from "./pull-request-body.js";
import { checkOnlyDesignIsNew, pushDesign } from "./push-design.js";

export type PullRequest = z.infer<typeof pullRequestSchema>;

export interface PullRequestDraft extends DesignStory {
  repo: string;
  github: GithubRepo;
  /** The design's branch, which is all that is pushed. */
  branch: string;
  /** The branch the pull request goes into, which must be on GitHub already. */
  base: string;
  name: string;
  pictures: PictureFiles;
}

const NOT_UNDERSTOOD = "GitHub's answer about the pull request couldn't be read. Look for it on GitHub.";

/** The pull requests in the JSON `gh pr list` printed; refused, in a sentence, when it isn't that. */
function pullRequestsIn(json: string): PullRequest[] {
  let listed: unknown;
  try {
    listed = JSON.parse(json);
  } catch {
    throw new Error(NOT_UNDERSTOOD);
  }
  const read = z.array(pullRequestSchema).safeParse(listed);
  if (!read.success) throw new Error(NOT_UNDERSTOOD);
  return read.data;
}

/** The pull request `gh pr create` made, read from its address, which `gh` prints last. */
function createdFrom(output: string): PullRequest {
  const url = output.trim().split("\n").at(-1) ?? "";
  const number = readPullRequestNumber(url);
  if (number === undefined) throw new Error(NOT_UNDERSTOOD);
  return { number, url, state: "open" };
}

/** Runs `gh`, saying why it failed in a sentence: its own last line, or that GitHub is limiting requests. */
async function askGithub(repo: string, args: readonly string[], input = ""): Promise<string> {
  try {
    return await gh(repo, args, { input });
  } catch (error) {
    if (!(error instanceof GhError)) throw error;
    const isLimited = error.message.toLowerCase().includes("rate limit");
    throw new Error(
      isLimited
        ? "GitHub is limiting requests right now. Try again in a few minutes."
        : `GitHub said: ${error.message}`,
    );
  }
}

const LIST_ONE_OPEN = ["--state", "open", "--json", "number,url", "--limit", "1"];

/** The open pull request from the branch, if it has one. One merged or closed isn't the design's any more. */
async function openPullRequestFor(
  repo: string,
  headOnGithub: readonly string[],
): Promise<PullRequest | undefined> {
  const listed = await askGithub(repo, ["pr", "list", ...headOnGithub, ...LIST_ONE_OPEN]);
  return pullRequestsIn(listed)[0];
}

const STATES_ON_GITHUB = { OPEN: "open", MERGED: "merged", CLOSED: "closed" } as const;
const answerSchema = z.object({ state: z.enum(["OPEN", "MERGED", "CLOSED"]) });

export type PullRequestState = (typeof STATES_ON_GITHUB)[keyof typeof STATES_ON_GITHUB];

/** Undefined when GitHub can't be asked right now, or says anything else: nothing is known, so nothing changes. */
export async function readPullRequestState(
  repo: string,
  github: GithubRepo,
  number: number,
): Promise<PullRequestState | undefined> {
  const view = ["pr", "view", String(number), "--repo", `${github.host}/${github.name}`, "--json", "state"];
  try {
    const answer = answerSchema.parse(JSON.parse(await gh(repo, view)));
    return STATES_ON_GITHUB[answer.state];
  } catch {
    return undefined;
  }
}

/**
 * Opens a pull request for a design, or takes the open one its branch already has: commits its pictures on its
 * branch, pushes that branch alone, never forced, and asks GitHub for the pull request into `base`. Nothing else is
 * pushed, no hook runs, and the checkout is never touched. Throws with why, in a sentence, when a step is refused.
 */
export async function openPullRequest(draft: PullRequestDraft): Promise<PullRequest> {
  const { repo, github, branch, base } = draft;
  const headOnGithub = ["--repo", `${github.host}/${github.name}`, "--head", branch];
  await checkOnlyDesignIsNew(repo, branch, base);
  const existing = await openPullRequestFor(repo, headOnGithub);
  if (existing !== undefined) return existing;
  const pictures = await commitPictures(draft);
  await pushDesign(repo, branch);
  const titled = ["--base", base, "--title", titleOf(draft.name), "--body-file", "-"];
  const create = ["pr", "create", ...headOnGithub, ...titled];
  const created = await askGithub(repo, create, bodyOf(draft, github, pictures)).catch((error: unknown) => {
    throw new Error(`${branch} was pushed, but the pull request wasn't opened. ${messageOf(error)}`);
  });
  return createdFrom(created);
}
