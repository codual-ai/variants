import { describe, expect, it } from "vitest";
import { githubAddress } from "../src/server/github-address.js";
import { withoutSecrets } from "../src/server/secrets.js";

const ACME = { host: "github.com", name: "acme/app" };

describe("a remote's address on GitHub", () => {
  it.each([
    ["https", "https://github.com/acme/app.git"],
    ["https with no .git", "https://github.com/acme/app"],
    ["https ending in a slash", "https://github.com/acme/app/"],
    ["ssh in full", "ssh://git@github.com/acme/app.git"],
    ["ssh in its short form", "git@github.com:acme/app.git"],
    ["a host in capitals over https", "https://GitHub.com/acme/app.git"],
    ["a host in capitals over ssh", "ssh://git@GitHub.com/acme/app.git"],
    ["a host in capitals in the short form", "git@GITHUB.COM:acme/app.git"],
  ])("reads %s", (_form, address) => {
    expect(githubAddress(address)).toEqual(ACME);
  });

  it("reads a company's own host on GitHub Enterprise Cloud, and dots, dashes and underscores in names", () => {
    expect(githubAddress("git@acme.ghe.com:design-team/my_app.ios.git")).toEqual({
      host: "acme.ghe.com",
      name: "design-team/my_app.ios",
    });
  });

  it.each([
    ["another host", "https://example.com/acme/app.git"],
    ["a host that only ends like GitHub's", "https://notgithub.com/acme/app.git"],
    ["a name and password", "https://someone:secret@github.com/acme/app.git"],
    ["a name over https", "https://someone@github.com/acme/app.git"],
    ["another user over ssh", "ssh://someone@github.com/acme/app.git"],
    ["an SSH alias for the host", "work:acme/app.git"],
    ["a port", "ssh://git@github.com:2222/acme/app.git"],
    ["plain http", "http://github.com/acme/app.git"],
    ["no repository name", "https://github.com/acme"],
    ["more than an owner and a name", "https://github.com/acme/app/tree/main"],
    ["a name with other characters", "https://github.com/acme/my%20app.git"],
    ["a query", "https://github.com/acme/app.git?ref=main"],
    ["a folder on this computer", "/Users/someone/app.git"],
    ["nothing", ""],
  ])("doesn't recognise %s", (_what, address) => {
    expect(githubAddress(address)).toBeUndefined();
  });
});

describe("hiding secrets", () => {
  it.each(["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_"])("hides a token starting %s", (start) => {
    expect(withoutSecrets(`bad credentials for ${start}Abc123_x, try again`)).toBe(
      "bad credentials for [hidden], try again",
    );
  });

  it("hides a sign-in written inside an address, and leaves other words alone", () => {
    expect(withoutSecrets("unable to access 'https://someone:hunter2@github.com/acme/app.git/'")).toBe(
      "unable to access 'https://[hidden]@github.com/acme/app.git/'",
    );
    expect(withoutSecrets("ghost writers email someone@example.com")).toBe(
      "ghost writers email someone@example.com",
    );
  });
});
