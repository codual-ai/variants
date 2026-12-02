import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitIn, tempDir, writeFiles } from "../../../packages/runner/tests/helpers/repo.js";
import { applyVariant, undoVariant } from "../src/server/apply-variant.js";
import { MAX_SAME_NAME, slugOf } from "../src/server/design-branch.js";
import { SCREEN_FILE, SCREEN_TEXT } from "./helpers/fakes.js";
import { appRepo } from "./helpers/served.js";

const VARIANT_TEXT = "export default function PaywallScreen() { return 'variant'; }\n";
const NEW_FILE = "src/[plan] card.tsx";
const NAME = "Plans first";
const BRANCH = "design/plans-first";

/** A variant on its own branch, from `from`, with `change` made in its worktree. */
async function variantOf(
  repo: string,
  branch: string,
  from: string,
  change: (worktree: string) => Promise<void> | void,
) {
  const worktree = path.join(await tempDir(), "variant");
  gitIn(repo, "worktree", "add", "--quiet", "-b", branch, worktree, from);
  await change(worktree);
  gitIn(worktree, "add", "--all");
  gitIn(worktree, "commit", "--quiet", "-m", "Variant");
  const commit = gitIn(worktree, "rev-parse", "HEAD");
  gitIn(repo, "worktree", "remove", worktree);
  return commit;
}

/** The app, with a variant that changes the screen and adds a file beside it. */
async function withVariant() {
  const app = await appRepo();
  const commit = await variantOf(app.repo, "variants/run1/1", app.baseCommit, (worktree) =>
    writeFiles(worktree, {
      [SCREEN_FILE]: VARIANT_TEXT,
      [NEW_FILE]: "export const PlanCard = () => null;\n",
    }),
  );
  return { ...app, request: { repo: app.repo, chain: [app.baseCommit] as [string], commit, name: NAME } };
}

const read = (repo: string, rel: string) => readFile(path.join(repo, rel), "utf8");
/** The checkout as git sees it: where HEAD is, and every staged, unstaged and untracked change. */
const checkout = (repo: string) =>
  [gitIn(repo, "rev-parse", "HEAD"), gitIn(repo, "status", "--porcelain", "--branch")].join("\n");
const branches = (repo: string) => gitIn(repo, "branch", "--list", "design/*", "--format=%(refname:short)");

describe("saving a variant as a branch", () => {
  it("puts its files in one commit on a new branch, from the commit you're on", async () => {
    const { repo, baseCommit, request } = await withVariant();
    const applied = await applyVariant(request);
    expect(applied).toEqual({ ok: true, branch: BRANCH, commit: gitIn(repo, "rev-parse", BRANCH) });
    expect(gitIn(repo, "rev-parse", `${BRANCH}^`)).toBe(baseCommit);
    expect(gitIn(repo, "log", "-1", "--format=%s by %an <%ae>", BRANCH)).toBe(
      "Design: Plans first by Sample Owner <owner@example.com>",
    );
    expect(gitIn(repo, "show", `${BRANCH}:${SCREEN_FILE}`)).toBe(VARIANT_TEXT.trim());
    expect(gitIn(repo, "diff", "--name-only", request.commit, BRANCH)).toBe("");
  });

  it("leaves your branch, staged, uncommitted and untracked files as they are", async () => {
    const { repo, request } = await withVariant();
    await writeFiles(repo, {
      [SCREEN_FILE]: "unsaved work\n",
      "README.md": "Staged\n",
      [NEW_FILE]: "mine\n",
    });
    gitIn(repo, "add", "README.md");
    const before = checkout(repo);
    expect(await applyVariant(request)).toMatchObject({ ok: true, branch: BRANCH });
    expect(checkout(repo)).toBe(before);
    expect(before).toContain("## main");
    expect(await read(repo, SCREEN_FILE)).toBe("unsaved work\n");
    expect(await read(repo, NEW_FILE)).toBe("mine\n");
    expect(gitIn(repo, "show", `${BRANCH}:README.md`)).toBe("Sample");
  });

  it("applies with no branch checked out, from that commit", async () => {
    const { repo, baseCommit, request } = await withVariant();
    gitIn(repo, "checkout", "--quiet", "--detach");
    const before = checkout(repo);
    expect(await applyVariant(request)).toMatchObject({ ok: true, branch: BRANCH });
    expect(checkout(repo)).toBe(before);
    expect(gitIn(repo, "rev-parse", `${BRANCH}^`)).toBe(baseCommit);
  });

  it("adds a number when a branch already has the design's name", async () => {
    const { repo, request } = await withVariant();
    gitIn(repo, "branch", BRANCH);
    const mine = gitIn(repo, "rev-parse", BRANCH);
    expect(await applyVariant(request)).toMatchObject({ ok: true, branch: `${BRANCH}-2` });
    expect(await applyVariant(request)).toMatchObject({ ok: true, branch: `${BRANCH}-3` });
    expect(gitIn(repo, "rev-parse", BRANCH)).toBe(mine);
  });

  it("adds a number when branches under the design's name leave git no room for it", async () => {
    const { repo, request } = await withVariant();
    gitIn(repo, "branch", `${BRANCH}/child`);
    expect(await applyVariant(request)).toMatchObject({ ok: true, branch: `${BRANCH}-2` });
  });

  it.each([
    ["a folder where the variant's file goes", `${NEW_FILE}/mine.txt`],
    ["a file where the variant's file's folder goes", "extras"],
  ])("refuses when your branch has since got %s", async (_what, mine) => {
    const app = await appRepo();
    const commit = await variantOf(app.repo, "variants/run1/1", app.baseCommit, (worktree) =>
      writeFiles(worktree, { [NEW_FILE]: "export {};\n", "extras/Badge.tsx": "export {};\n" }),
    );
    await writeFiles(app.repo, { [mine]: "mine\n" });
    gitIn(app.repo, "add", "--all");
    gitIn(app.repo, "commit", "--quiet", "-m", "Mine");
    expect(await applyVariant({ repo: app.repo, chain: [app.baseCommit], commit, name: NAME })).toEqual({
      ok: false,
      reason: expect.stringContaining("Your branch now has other files where"),
    });
    expect(branches(app.repo)).toBe("");
  });

  it("leaves no part of its own index in a repository that splits the index", async () => {
    const { repo, request } = await withVariant();
    gitIn(repo, "config", "core.splitIndex", "true");
    const gitFolder = path.join(repo, ".git");
    const before = await readdir(gitFolder);
    expect(await applyVariant(request)).toMatchObject({ ok: true });
    expect((await readdir(gitFolder)).filter((name) => !before.includes(name))).toEqual([]);
  });

  it("refuses once too many branches have the design's name, or one named design is in the way", async () => {
    const { repo, request } = await withVariant();
    gitIn(repo, "branch", BRANCH);
    for (let count = 2; count <= MAX_SAME_NAME; count++) gitIn(repo, "branch", `${BRANCH}-${count}`);
    const taken = branches(repo);
    expect(await applyVariant(request)).toEqual({
      ok: false,
      reason: expect.stringContaining(`${MAX_SAME_NAME} branches named after ${NAME}`),
    });
    expect(branches(repo)).toBe(taken);

    const other = await withVariant();
    gitIn(other.repo, "branch", "design");
    expect(await applyVariant(other.request)).toEqual({
      ok: false,
      reason: expect.stringContaining("Your branch named design"),
    });
  });

  it.each(["MERGE_HEAD", "rebase-merge", "CHERRY_PICK_HEAD"])(
    "refuses during a merge, rebase or cherry-pick (%s)",
    async (marker) => {
      const { repo, request } = await withVariant();
      await writeFile(path.join(repo, gitIn(repo, "rev-parse", "--git-path", marker)), `${request.commit}\n`);
      expect(await applyVariant(request)).toEqual({
        ok: false,
        reason: "Finish the merge, rebase or cherry-pick in progress, then save this variant.",
      });
      expect(branches(repo)).toBe("");
    },
  );

  it("refuses when the screen changed in your branch since the variants were made", async () => {
    const { repo, request } = await withVariant();
    await writeFile(path.join(repo, SCREEN_FILE), `${SCREEN_TEXT}// newer\n`);
    gitIn(repo, "commit", "--quiet", "--all", "-m", "Newer screen");
    expect(await applyVariant(request)).toEqual({
      ok: false,
      reason: expect.stringContaining(`${SCREEN_FILE} changed in your branch since these variants were made`),
    });
    expect(branches(repo)).toBe("");
  });

  it("refuses when git has no name or email for the commit", async () => {
    const { repo, request } = await withVariant();
    gitIn(repo, "config", "user.email", "");
    expect(await applyVariant(request)).toEqual({
      ok: false,
      reason: expect.stringContaining("Git doesn't know your name and email yet"),
    });
    expect(branches(repo)).toBe("");
  });

  it("applies a refine of a variant you merged, with only what the refine changed", async () => {
    const app = await withVariant();
    expect(await applyVariant(app.request)).toMatchObject({ ok: true });
    gitIn(app.repo, "merge", "--quiet", "--ff-only", BRANCH);
    expect(await applyVariant(app.request)).toEqual({
      ok: false,
      reason: "This variant has no changes to save.",
    });

    const refined = VARIANT_TEXT.replace("'variant'", "'refined'");
    const refine = await variantOf(app.repo, "variants/run2/1", app.request.commit, (worktree) =>
      writeFiles(worktree, { [SCREEN_FILE]: refined }),
    );
    const chain = [app.baseCommit, app.request.commit] as const;
    const applied = await applyVariant({ repo: app.repo, chain, commit: refine, name: "Plans, refined" });
    expect(applied).toMatchObject({ ok: true, branch: "design/plans-refined" });
    expect(gitIn(app.repo, "diff", "--name-only", "HEAD", "design/plans-refined")).toBe(SCREEN_FILE);
    expect(gitIn(app.repo, "rev-parse", "design/plans-refined^")).toBe(gitIn(app.repo, "rev-parse", "HEAD"));
    expect(await read(app.repo, SCREEN_FILE)).toBe(VARIANT_TEXT);
  });

  it("takes a file the variant deletes out of the new branch only", async () => {
    const app = await appRepo();
    const commit = await variantOf(app.repo, "variants/run1/1", app.baseCommit, (worktree) => {
      gitIn(worktree, "rm", "--quiet", "README.md");
    });
    const result = await applyVariant({ repo: app.repo, chain: [app.baseCommit], commit, name: NAME });
    expect(result).toMatchObject({ ok: true });
    expect(gitIn(app.repo, "ls-tree", "--name-only", BRANCH)).toBe("src");
    expect(await read(app.repo, "README.md")).toBe("Sample\n");
  });
});

describe("undoing a save", () => {
  async function applied() {
    const app = await withVariant();
    const result = await applyVariant(app.request);
    if (!result.ok) throw new Error(result.reason);
    return { repo: app.repo, undo: { repo: app.repo, branch: result.branch, commit: result.commit } };
  }

  it("deletes its branch, and nothing else", async () => {
    const { repo, undo } = await applied();
    gitIn(repo, "branch", "design/mine");
    await writeFile(path.join(repo, SCREEN_FILE), "unsaved work\n");
    const before = checkout(repo);
    expect(await undoVariant(undo)).toEqual({ ok: true });
    expect(branches(repo)).toBe("design/mine");
    expect(checkout(repo)).toBe(before);
    expect(await undoVariant(undo)).toEqual({ ok: true });
  });

  it("leaves a branch you committed to since", async () => {
    const { repo, undo } = await applied();
    gitIn(repo, "branch", "--force", BRANCH, "main");
    expect(await undoVariant(undo)).toEqual({
      ok: false,
      reason: expect.stringContaining(`${BRANCH} has changed since`),
    });
    expect(branches(repo)).toBe(BRANCH);
  });

  it("leaves a branch you have checked out", async () => {
    const { repo, undo } = await applied();
    gitIn(repo, "checkout", "--quiet", BRANCH);
    expect(await undoVariant(undo)).toEqual({
      ok: false,
      reason: `${BRANCH} is checked out, so it was kept. Delete it yourself if you don't want it.`,
    });
    expect(branches(repo)).toBe(BRANCH);
  });

  it("leaves a branch a rebase stopped on a conflict is moving", async () => {
    const { repo, undo } = await applied();
    await writeFile(path.join(repo, SCREEN_FILE), "mine\n");
    gitIn(repo, "commit", "--quiet", "--all", "-m", "Mine");
    gitIn(repo, "checkout", "--quiet", BRANCH);
    expect(() => gitIn(repo, "rebase", "--quiet", "main")).toThrow();
    expect(gitIn(repo, "rev-parse", BRANCH)).toBe(undo.commit);
    expect(await undoVariant(undo)).toEqual({
      ok: false,
      reason: expect.stringContaining(`${BRANCH} is being rebased, so it was kept`),
    });
    expect(branches(repo)).toBe(BRANCH);
  });

  it("leaves a branch made to point at another, and the one it points at", async () => {
    const { repo, undo } = await applied();
    gitIn(repo, "branch", "design/mine", BRANCH);
    gitIn(repo, "symbolic-ref", `refs/heads/${BRANCH}`, "refs/heads/design/mine");
    expect(await undoVariant(undo)).toEqual({
      ok: false,
      reason: expect.stringContaining(`${BRANCH} has changed since, so it was kept`),
    });
    expect(branches(repo)).toBe(`design/mine\n${BRANCH}`);
  });
});

describe("a design's branch name", () => {
  it.each([
    ["Warm glow, table!", "warm-glow-table"],
    ["  Café  Été ", "café-été"],
    ["run1/2", "run1-2"],
    ["★ ★", "untitled"],
    [`${"long ".repeat(20)}name`, "long-long-long-long-long-long-long-long-long-long"],
  ])("reads %j as %j", (name, slug) => {
    expect(slugOf(name)).toBe(slug);
  });
});
