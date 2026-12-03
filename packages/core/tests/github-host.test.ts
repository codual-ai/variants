import { describe, expect, it } from "vitest";
import { isGithubHost, isPullRequestUrl } from "../src/github-host.js";

describe("a pull request's address", () => {
  it.each([
    "https://github.com/acme/app/pull/12",
    "https://acme.ghe.com/design-team/app/pull/7",
    "https://github.com/acme/app/pull/12/",
  ])("takes %s", (address) => {
    expect(isPullRequestUrl(address)).toBe(true);
  });

  it.each([
    ["a script", "javascript:alert(1)//github.com/acme/app/pull/12"],
    ["plain http", "http://github.com/acme/app/pull/12"],
    ["another host", "https://example.com/acme/app/pull/12"],
    ["a host that only ends like GitHub's", "https://notgithub.com/acme/app/pull/12"],
    ["a sign-in written into it", "https://user:secret@github.com/acme/app/pull/12"],
    ["an issue", "https://github.com/acme/app/issues/12"],
    ["no number", "https://github.com/acme/app/pull/new"],
    ["more after the number", "https://github.com/acme/app/pull/12/files"],
    ["words that aren't an address", "not an address"],
  ])("refuses %s", (_what, address) => {
    expect(isPullRequestUrl(address)).toBe(false);
  });

  it("knows GitHub's hosts", () => {
    expect([
      isGithubHost("github.com"),
      isGithubHost("acme.ghe.com"),
      isGithubHost("ghe.com.example"),
    ]).toEqual([true, true, false]);
  });
});
