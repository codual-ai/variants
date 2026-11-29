import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitIn, tempDir, writeFiles } from "../../../packages/runner/tests/helpers/repo.js";
import { applyVariant, CHANGED_SINCE, undoVariant } from "../src/server/apply-variant.js";
import { SCREEN_FILE, SCREEN_TEXT } from "./helpers/fakes.js";
import { appRepo } from "./helpers/served.js";

const VARIANT_TEXT = "export default function PaywallScreen() { return 'variant'; }\n";
const NEW_FILE = "src/PlanCard.tsx";

/** A variant of the app on its own branch, from the base commit, with `files` changed. */
async function variantOf(
  app: { repo: string; baseCommit: string },
  branch: string,
  files: Record<string, string>,
) {
  const worktree = path.join(await tempDir(), "variant");
  gitIn(app.repo, "worktree", "add", "--quiet", "-b", branch, worktree, app.baseCommit);
  await writeFiles(worktree, files);
  gitIn(worktree, "add", "--all");
  gitIn(worktree, "commit", "--quiet", "-m", "Variant");
  const commit = gitIn(worktree, "rev-parse", "HEAD");
  gitIn(app.repo, "worktree", "remove", worktree);
  return commit;
}

/** The app, with a variant that changes the screen and adds a file beside it. */
async function withVariant() {
  const app = await appRepo();
  const commit = await variantOf(app, "variants/run1/1", {
    [SCREEN_FILE]: VARIANT_TEXT,
    [NEW_FILE]: "export const PlanCard = () => null;\n",
  });
  return { ...app, request: { repo: app.repo, chain: [app.baseCommit] as [string], commit } };
}

const read = (repo: string, rel: string) => readFile(path.join(repo, rel), "utf8");

describe("using a variant", () => {
  it("writes the variant's files into the working tree, uncommitted, and touches nothing else", async () => {
    const { repo, request } = await withVariant();
    await writeFile(path.join(repo, "README.md"), "My notes\n");
    expect(await applyVariant(request)).toEqual({ ok: true, files: [SCREEN_FILE, NEW_FILE], replaced: [] });
    expect(await read(repo, SCREEN_FILE)).toBe(VARIANT_TEXT);
    expect(await read(repo, "README.md")).toBe("My notes\n");
    expect(gitIn(repo, "rev-parse", "HEAD")).toBe(request.chain[0]);
    const status = gitIn(repo, "status", "--porcelain")
      .split("\n")
      .map((line) => line.trim());
    expect(status.sort()).toEqual([`?? ${NEW_FILE}`, "M README.md", `M ${SCREEN_FILE}`]);
  });

  it("refuses when one of the variant's files has uncommitted changes", async () => {
    const { repo, request } = await withVariant();
    await writeFile(path.join(repo, SCREEN_FILE), "unsaved work\n");
    const result = await applyVariant(request);
    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining(`uncommitted changes to ${SCREEN_FILE}`),
    });
    expect(await read(repo, SCREEN_FILE)).toBe("unsaved work\n");
  });

  it("refuses to overwrite an untracked file where the variant adds one", async () => {
    const { repo, request } = await withVariant();
    await writeFile(path.join(repo, NEW_FILE), "mine\n");
    expect(await applyVariant(request)).toMatchObject({ ok: false });
    expect(await read(repo, NEW_FILE)).toBe("mine\n");
  });

  it("refuses when the screen changed in your branch since the variants were made", async () => {
    const { repo, request } = await withVariant();
    await writeFile(path.join(repo, SCREEN_FILE), `${SCREEN_TEXT}// newer\n`);
    gitIn(repo, "commit", "--quiet", "--all", "-m", "Newer screen");
    expect(await applyVariant(request)).toEqual({
      ok: false,
      reason: expect.stringContaining("changed in your branch since these variants were made"),
    });
    expect(await read(repo, SCREEN_FILE)).toBe(`${SCREEN_TEXT}// newer\n`);
  });

  it("refuses when a file or symlink stands where the variant's new file's folder goes", async () => {
    const { repo, request } = await withVariant();
    await rm(path.join(repo, "src"), { recursive: true });
    await writeFile(path.join(repo, "src"), "not a folder\n");
    expect(await applyVariant(request)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("would go"),
    });
    expect(await read(repo, "src")).toBe("not a folder\n");
  });

  it("replaces a first variant still uncommitted with a second, and Undo puts the first one back", async () => {
    const app = await withVariant();
    const first = await applyVariant(app.request);
    expect(first).toMatchObject({ ok: true });
    const secondText = "export default function PaywallScreen() { return 'second'; }\n";
    const second = await variantOf(app, "variants/run1/2", { [SCREEN_FILE]: secondText });
    const replacing = await applyVariant({ ...app.request, commit: second, earlier: app.request.commit });
    expect(replacing).toEqual({ ok: true, files: [SCREEN_FILE], replaced: [SCREEN_FILE, NEW_FILE] });
    expect(await read(app.repo, SCREEN_FILE)).toBe(secondText);
    expect(existsSync(path.join(app.repo, NEW_FILE))).toBe(false);

    const replaced = { commit: app.request.commit, files: replacing.ok ? replacing.replaced : [] };
    expect(await undoVariant({ repo: app.repo, commit: second, files: [SCREEN_FILE], replaced })).toEqual({
      ok: true,
    });
    expect(await read(app.repo, SCREEN_FILE)).toBe(VARIANT_TEXT);
    expect(existsSync(path.join(app.repo, NEW_FILE))).toBe(true);
  });

  it("won't undo a second variant over a file only the first one wrote, edited by hand since", async () => {
    const app = await withVariant();
    expect(await applyVariant(app.request)).toMatchObject({ ok: true });
    const secondText = "export default function PaywallScreen() { return 'second'; }\n";
    const second = await variantOf(app, "variants/run1/2", { [SCREEN_FILE]: secondText });
    const replacing = await applyVariant({ ...app.request, commit: second, earlier: app.request.commit });
    if (!replacing.ok) throw new Error(replacing.reason);
    await writeFile(path.join(app.repo, NEW_FILE), "mine\n");
    const replaced = { commit: app.request.commit, files: replacing.replaced };
    expect(await undoVariant({ repo: app.repo, commit: second, files: [SCREEN_FILE], replaced })).toEqual({
      ok: false,
      reason: CHANGED_SINCE,
    });
    expect(await read(app.repo, NEW_FILE)).toBe("mine\n");
    expect(await read(app.repo, SCREEN_FILE)).toBe(secondText);
  });

  it("refuses a second variant when the first one's files were edited by hand since", async () => {
    const app = await withVariant();
    expect(await applyVariant(app.request)).toMatchObject({ ok: true });
    await writeFile(path.join(app.repo, SCREEN_FILE), "edited by hand\n");
    const second = await variantOf(app, "variants/run1/2", { "src/Other.tsx": "export const Other = 1;\n" });
    const result = await applyVariant({ ...app.request, commit: second, earlier: app.request.commit });
    expect(result).toMatchObject({
      ok: false,
      reason: expect.stringContaining(`uncommitted changes to ${SCREEN_FILE}`),
    });
    expect(existsSync(path.join(app.repo, "src/Other.tsx"))).toBe(false);
    expect(await read(app.repo, SCREEN_FILE)).toBe("edited by hand\n");
  });

  it("refuses during a merge, rebase or cherry-pick", async () => {
    const { repo, request } = await withVariant();
    await writeFile(
      path.join(repo, gitIn(repo, "rev-parse", "--git-path", "MERGE_HEAD")),
      `${request.commit}\n`,
    );
    expect(await applyVariant(request)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("merge"),
    });
    expect(await read(repo, SCREEN_FILE)).toBe(SCREEN_TEXT);
  });

  it("uses a refine of a variant you committed, and of one you didn't", async () => {
    const app = await withVariant();
    expect(await applyVariant(app.request)).toMatchObject({ ok: true });
    gitIn(app.repo, "add", "--all");
    gitIn(app.repo, "commit", "--quiet", "-m", "Use the variant");
    const refined = VARIANT_TEXT.replace("'variant'", "'refined'");
    const worktree = path.join(await tempDir(), "refine");
    gitIn(app.repo, "worktree", "add", "--quiet", "-b", "variants/run2/1", worktree, app.request.commit);
    await writeFiles(worktree, { [SCREEN_FILE]: refined });
    gitIn(worktree, "commit", "--quiet", "--all", "-m", "Refine");
    const refine = gitIn(worktree, "rev-parse", "HEAD");
    gitIn(app.repo, "worktree", "remove", worktree);
    const chain = [app.baseCommit, app.request.commit] as const;
    expect(await applyVariant({ repo: app.repo, chain, commit: refine })).toMatchObject({ ok: true });
    expect(await read(app.repo, SCREEN_FILE)).toBe(refined);

    gitIn(app.repo, "checkout", "--quiet", "--", SCREEN_FILE);
    gitIn(app.repo, "reset", "--quiet", "--hard", app.baseCommit);
    expect(await applyVariant({ repo: app.repo, chain, commit: refine })).toMatchObject({ ok: true });
    expect(await read(app.repo, SCREEN_FILE)).toBe(refined);
    expect(await read(app.repo, NEW_FILE)).toContain("PlanCard");
  });

  it("uses a refine that takes out a file its unused parent added", async () => {
    const app = await withVariant();
    const worktree = path.join(await tempDir(), "refine");
    gitIn(app.repo, "worktree", "add", "--quiet", "-b", "variants/run2/1", worktree, app.request.commit);
    gitIn(worktree, "rm", "--quiet", NEW_FILE);
    gitIn(worktree, "commit", "--quiet", "-m", "Refine without the card");
    const refine = gitIn(worktree, "rev-parse", "HEAD");
    gitIn(app.repo, "worktree", "remove", worktree);
    const chain = [app.baseCommit, app.request.commit] as const;
    expect(await applyVariant({ repo: app.repo, chain, commit: refine })).toEqual({
      ok: true,
      files: [SCREEN_FILE],
      replaced: [],
    });
    expect(await read(app.repo, SCREEN_FILE)).toBe(VARIANT_TEXT);
    expect(existsSync(path.join(app.repo, NEW_FILE))).toBe(false);
  });

  it("still deletes a file the variant takes out of the working tree", async () => {
    const app = await appRepo();
    const worktree = path.join(await tempDir(), "deleting");
    gitIn(app.repo, "worktree", "add", "--quiet", "-b", "variants/run1/1", worktree, app.baseCommit);
    gitIn(worktree, "rm", "--quiet", "README.md");
    gitIn(worktree, "commit", "--quiet", "-m", "Delete the readme");
    const commit = gitIn(worktree, "rev-parse", "HEAD");
    gitIn(app.repo, "worktree", "remove", worktree);
    const result = await applyVariant({ repo: app.repo, chain: [app.baseCommit], commit });
    expect(result).toEqual({ ok: true, files: ["README.md"], replaced: [] });
    expect(existsSync(path.join(app.repo, "README.md"))).toBe(false);
  });
});
