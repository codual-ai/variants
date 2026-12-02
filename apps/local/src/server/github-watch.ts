import { type GithubStatus, githubStatus } from "./github.js";
import type { GithubRepo } from "./github-address.js";
import { type PullRequestState, readPullRequestState } from "./pull-request.js";

// How long a check that found the project on GitHub is trusted, and the least time between two sweeps.
const CHECK_EVERY_MS = 30_000;

/** What Codual knows about the project on GitHub: whether it is there, and how its pull requests are doing. */
export class GithubWatch {
  #known: { status: GithubStatus; at: number } | undefined;
  #checking: Promise<GithubStatus> | undefined;
  #sweptAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly repo: string,
    private readonly onChange: () => void,
  ) {}

  /** `null` before the first check. */
  get status(): GithubStatus | null {
    return this.#known?.status ?? null;
  }

  /** One check runs at a time: whoever asks meanwhile gets the same answer. */
  readStatus(): Promise<GithubStatus> {
    const known = this.#known;
    // Only a yes is trusted for a while: a no is asked again, so it turns right after `gh auth login`.
    const isTrusted = known?.status.ok === true && Date.now() - known.at < CHECK_EVERY_MS;
    if (isTrusted) return Promise.resolve(known.status);
    this.#checking ??= githubStatus(this.repo)
      .then((status) => {
        this.#known = { status, at: Date.now() };
        this.onChange();
        return status;
      })
      .finally(() => {
        this.#checking = undefined;
      });
    return this.#checking;
  }

  /** A sweep asks GitHub about every pull request, so it runs at most every `CHECK_EVERY_MS`, whoever asks. */
  isSweepDue(): boolean {
    return Date.now() - this.#sweptAt >= CHECK_EVERY_MS;
  }

  markSwept(): void {
    this.#sweptAt = Date.now();
  }

  async readPullRequestStates(
    github: GithubRepo,
    numbers: readonly number[],
  ): Promise<ReadonlyMap<number, PullRequestState | undefined>> {
    const askedTogether = numbers.map(async (number) => {
      const state = await readPullRequestState(this.repo, github, number);
      return [number, state] as const;
    });
    return new Map(await Promise.all(askedTogether));
  }
}
