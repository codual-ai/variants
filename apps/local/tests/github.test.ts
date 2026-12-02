import { rm } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { githubStatus } from "../src/server/github.js";
import { onGithub, withoutGh } from "./helpers/github.js";
import { openWorkspace, servedWorkspace } from "./helpers/served.js";

describe("whether the project is on GitHub", () => {
  it("says it is once origin is there and gh is signed in, and why not otherwise, never the token", async () => {
    const { post, workspace, app } = await servedWorkspace();
    expect(workspace.snapshot().project.github).toBeNull();
    await post("/api/github", {});
    expect(workspace.snapshot().project.github).toEqual({
      ok: false,
      reason: "This project has no origin remote.",
    });

    const github = await onGithub(app.repo);
    const fresh = await openWorkspace(app, await tempDir());
    await fresh.workspace.checkGithub();
    expect(fresh.workspace.snapshot().project.github).toEqual({ ok: true, repo: "acme/app" });
    expect(JSON.stringify(fresh.workspace.snapshot())).not.toContain("gho_");
    // Trusted for a while: asked again at once, gh isn't run again.
    await github.answer("signed-out");
    await fresh.workspace.checkGithub();
    expect(await github.calls()).toEqual([["auth", "token", "--hostname", "github.com"]]);
  });

  it("asks again after a no, so it turns right after signing in", async () => {
    const { workspace, app } = await servedWorkspace();
    const github = await onGithub(app.repo);
    await github.answer("signed-out");
    await workspace.checkGithub();
    expect(workspace.snapshot().project.github).toMatchObject({ ok: false });
    await rm(path.join(github.bin, "signed-out"));
    await workspace.checkGithub();
    expect(workspace.snapshot().project.github).toEqual({ ok: true, repo: "acme/app" });
  });

  it("says gh didn't answer, never that it isn't signed in, when it takes too long", async () => {
    const { app } = await servedWorkspace();
    await (await onGithub(app.repo)).answer("slow");
    expect(await githubStatus(app.repo, 100)).toEqual({
      ok: false,
      reason: "GitHub's gh command didn't answer. Try again.",
    });
  });

  it("runs gh with its sign-in and the proxy settings, and nothing else of the environment", async () => {
    const { workspace, app } = await servedWorkspace();
    const github = await onGithub(app.repo);
    vi.stubEnv("HTTPS_PROXY", "http://proxy.test:8080");
    vi.stubEnv("no_proxy", "localhost");
    vi.stubEnv("GH_TOKEN", "gho_fromtheshell");
    vi.stubEnv("SOME_SECRET", "not for gh");
    await workspace.checkGithub();
    const env = await github.env();
    expect(env).toContain("HTTPS_PROXY=http://proxy.test:8080");
    expect(env).toContain("no_proxy=localhost");
    expect(env).toContain("GH_TOKEN=gho_fromtheshell");
    expect(env).toContain("GH_PROMPT_DISABLED=1");
    expect(env).not.toContain("SOME_SECRET");
  });

  it.each([
    ["holds a name and password", "https://someone:gho_secret@github.com/acme/app.git"],
    ["names the host by an SSH alias", "work:acme/app.git"],
    ["is somewhere else", "https://example.com/acme/app.git"],
  ])("says the address isn't recognised, and never shows it, when origin %s", async (_what, url) => {
    const { workspace, app } = await servedWorkspace();
    gitIn(app.repo, "remote", "add", "origin", url);
    await workspace.checkGithub();
    expect(workspace.snapshot().project.github).toEqual({
      ok: false,
      reason: "This project's origin remote isn't recognised as a GitHub address.",
    });
  });

  it.each([
    [
      "isn't signed in",
      () => undefined,
      "GitHub's gh command isn't signed in to github.com. Run gh auth login.",
    ],
    ["isn't installed", withoutGh, "GitHub's gh command isn't installed."],
  ])("says when gh %s", async (_what, arrange, reason) => {
    const { workspace, app } = await servedWorkspace();
    await (await onGithub(app.repo)).answer("signed-out");
    await arrange();
    await workspace.checkGithub();
    expect(workspace.snapshot().project.github).toEqual({ ok: false, reason });
  });
});
