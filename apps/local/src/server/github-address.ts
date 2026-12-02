/** Reads a git remote's address as a place on GitHub: its host, owner and name. */

/** The project's place on GitHub. */
export interface GithubRepo {
  host: string;
  /** "owner/name". */
  name: string;
}

const GITHUB = "github.com";
// GitHub Enterprise Cloud gives each company its own host under this name.
const ENTERPRISE_CLOUD = ".ghe.com";
// The short form git accepts for ssh: `git@host:owner/name`.
const SHORT_SSH = /^git@([^/:]+):(.+)$/;
const GIT_SUFFIX = ".git";
// What GitHub allows in an owner's or a repository's name.
const NAME = /^[\w.-]+$/;

/** The short ssh form written out in full, `ssh://git@host/owner/name`; any other address as it is. */
const inFull = (address: string) => address.replace(SHORT_SSH, "ssh://git@$1/$2");

const isGithubHost = (host: string) => host === GITHUB || host.endsWith(ENTERPRISE_CLOUD);

/** Whether the address signs in as GitHub's own do: nobody over https, `git` over ssh, never with a password. */
function hasGithubSignIn({ protocol, username, password }: URL): boolean {
  if (password !== "") return false;
  if (protocol === "https:") return username === "";
  return protocol === "ssh:" && username === "git";
}

const withoutSuffix = (text: string, suffix: string) =>
  text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;

/** A path's parts, between its slashes: `/acme/app.git/` is "acme" and "app.git". */
const partsOf = (pathname: string) => pathname.split("/").filter((part) => part !== "");

/** The owner and name in an address's path, `/owner/name.git`; undefined when the path is anything else. */
function ownerAndName(pathname: string): string | undefined {
  const [owner, repository, ...more] = partsOf(pathname);
  if (owner === undefined || repository === undefined || more.length > 0) return undefined;
  const name = withoutSuffix(repository, GIT_SUFFIX);
  return NAME.test(owner) && NAME.test(name) ? `${owner}/${name}` : undefined;
}

/**
 * The place on GitHub a remote's address names, or undefined when it isn't recognised as one: another host, a port,
 * an SSH alias for the host, or a name or password written into it.
 */
export function githubAddress(address: string): GithubRepo | undefined {
  const written = inFull(address);
  if (!URL.canParse(written)) return undefined;
  const url = new URL(written);
  // Capitals don't matter in a host name, and only an https address comes back in lower case.
  const host = url.hostname.toLowerCase();
  const isPlain = url.port === "" && url.search === "" && url.hash === "";
  if (!isPlain || !hasGithubSignIn(url) || !isGithubHost(host)) return undefined;
  const name = ownerAndName(url.pathname);
  return name === undefined ? undefined : { host, name };
}
