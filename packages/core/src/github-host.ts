/** github.com, or a company's own host on GitHub Enterprise Cloud (`acme.ghe.com`). */
export function isGithubHost(host: string): boolean {
  return host === "github.com" || host.endsWith(".ghe.com");
}

const DIGITS = /^\d+$/;

/** The number in a pull request's path, `/owner/name/pull/12`; undefined for any other path. */
function readNumberInPath(pathname: string): number | undefined {
  const [owner, repository, kind, number, ...more] = pathname.split("/").filter((part) => part !== "");
  const isPullRequest =
    owner !== undefined && repository !== undefined && kind === "pull" && more.length === 0;
  const isNumber = number !== undefined && DIGITS.test(number);
  return isPullRequest && isNumber ? Number(number) : undefined;
}

/**
 * The number of the pull request an address is for, when it is one on GitHub and safe to open as a link: https, a
 * GitHub host, no sign-in written into it, and a pull request's path. Undefined for anything else, such as a
 * `javascript:` address.
 */
export function readPullRequestNumber(address: string): number | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  const hasSignIn = url.username !== "" || url.password !== "";
  const isOnGithub = url.protocol === "https:" && !hasSignIn && isGithubHost(url.hostname);
  return isOnGithub ? readNumberInPath(url.pathname) : undefined;
}

export function isPullRequestUrl(address: string): boolean {
  return readPullRequestNumber(address) !== undefined;
}
