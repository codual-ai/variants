import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, symlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pruneRuns } from "../src/index.js";
import { gitIn, tempDir } from "./helpers/repo.js";
import {
  appRepo,
  LAYOUT_PLAN,
  LAYOUTS,
  startRun,
  worktreeOf,
  writeScreen,
  writeVariant,
} from "./helpers/runs.js";

const DAY_S = 24 * 60 * 60;

/** A fake git folder whose config runs a program on `git status`, as an agent could plant one. */
async function plantGitDir(dir: string, marker: string) {
  gitIn(dir, "init", "--quiet", "--bare", "evil.git");
  const evil = path.join(dir, "evil.git");
  const script = path.join(dir, "fsmonitor.sh");
  await writeFile(script, `#!/bin/sh\ntouch ${JSON.stringify(marker)}\n`, { mode: 0o755 });
  gitIn(evil, "config", "core.fsmonitor", script);
  gitIn(evil, "config", "core.bare", "false");
  return evil;
}

describe("an agent attacking Variance's git", () => {
  it("can't make git run a program by pointing the worktree's .git at its own config", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    const outside = await tempDir();
    const marker = path.join(outside, "ran");
    const evil = await plantGitDir(outside, marker);
    await writeScreen(run, 1, LAYOUTS[1]);
    await writeFile(path.join(worktreeOf(run, 1), ".git"), `gitdir: ${evil}\n`);
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: ["the variant's .git file was changed; leave git to Variance"],
    });
    expect(existsSync(marker)).toBe(false);
  });

  it("rejects a variant folder swapped for a symlink to another checkout", async () => {
    const { run, repo } = await startRun();
    run.plan(LAYOUT_PLAN);
    const outside = await tempDir();
    gitIn(outside, "clone", "--quiet", repo, "checkout");
    await rm(worktreeOf(run, 1), { recursive: true, force: true });
    await symlink(path.join(outside, "checkout"), worktreeOf(run, 1));
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: ["the variant's folder was replaced"],
    });
  });

  it("ignores git variables in Variance's own environment", async () => {
    const other = await tempDir();
    gitIn(other, "init", "--quiet");
    const app = await appRepo();
    process.env.GIT_DIR = path.join(other, ".git");
    try {
      const { run, repo } = await startRun({}, app);
      delete process.env.GIT_DIR;
      expect(gitIn(repo, "branch", "--list", `variance/${run.id}/1`)).toContain(run.id);
    } finally {
      delete process.env.GIT_DIR;
    }
  });

  it("refuses a FIFO in place of a screen file instead of hanging on it", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    const screen = path.join(worktreeOf(run, 1), "src/screen.tsx");
    await rm(screen);
    execFileSync("mkfifo", [screen]);
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("not symlinks")],
    });
  });
});

describe("cleaning up", () => {
  it("removes every worktree even when one was tampered with", async () => {
    const { run, repo } = await startRun();
    await writeVariant(run, 1, { ".git": "gitdir: /nowhere\n" });
    await run.close();
    expect(gitIn(repo, "worktree", "list").split("\n")).toHaveLength(1);
    expect(gitIn(repo, "branch", "--list", "variance/*")).toBe("");
  });

  it("prunes old runs: their folders, git's worktree records and the branches never accepted", async () => {
    const root = await tempDir();
    const workDir = path.join(root, "repo-folder");
    await mkdir(workDir);
    const app = await appRepo();
    const { run, repo } = await startRun({ workDir }, { ...app, workDir });
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 2, LAYOUTS[2]);
    await run.submit(2);
    const old = Date.now() / 1000 - 15 * DAY_S;
    await utimes(run.dir, old, old);
    expect(await pruneRuns({ root })).toBe(1);
    expect(existsSync(run.dir)).toBe(false);
    expect(gitIn(repo, "worktree", "list").split("\n")).toHaveLength(1);
    expect(gitIn(repo, "branch", "--list", "variance/*", "--format=%(refname:short)")).toBe(
      `variance/${run.id}/2`,
    );
  });
});
