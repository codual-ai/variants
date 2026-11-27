import { readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_RETRIES } from "../src/index.js";
import { gitIn, tempRepo } from "./helpers/repo.js";
import {
  appRepo,
  LAYOUT_PLAN,
  LAYOUTS,
  startRun,
  statusOf,
  worktreeOf,
  writeScreen,
  writeVariant,
} from "./helpers/runs.js";
import { BASE, SCREEN_FILE, screenSource } from "./helpers/screen.js";

describe("creating a run", () => {
  it("gives each variant its own branch and worktree at the base commit", async () => {
    const { run, repo, baseCommit } = await startRun();
    for (const number of [1, 2, 3] as const) {
      expect(gitIn(worktreeOf(run, number), "rev-parse", "HEAD")).toBe(baseCommit);
      expect(gitIn(repo, "rev-parse", `variants/${run.id}/${number}`)).toBe(baseCommit);
    }
    expect(run.variants.map((variant) => variant.id)).toEqual(
      [1, 2, 3].map((number) => `${run.id}/${number}`),
    );
    expect(run.tree.variants.map((variant) => [variant.parent, variant.status.state])).toEqual([
      [null, "built"],
      ["root", "drafting"],
      ["root", "drafting"],
      ["root", "drafting"],
    ]);
  });

  it("keeps the user's uncommitted changes out of every variant", async () => {
    const app = await appRepo();
    await writeFile(path.join(app.repo, SCREEN_FILE), "unsaved work\n");
    const { run } = await startRun({}, app);
    expect(await readFile(path.join(worktreeOf(run, 1), SCREEN_FILE), "utf8")).toBe(screenSource(BASE));
  });

  it("refuses a base that isn't a commit id, so no option or ref can be passed", async () => {
    await expect(startRun({ baseCommit: "--output=x" })).rejects.toThrow("isn't a commit id");
    await expect(startRun({ baseCommit: "main" })).rejects.toThrow("isn't a commit id");
  });

  it("refuses a work folder inside the repository", async () => {
    const app = await appRepo();
    await expect(startRun({ workDir: app.repo }, app)).rejects.toThrow("outside the repository");
  });

  it("removes what it made when the facts can't be read", async () => {
    const app = await tempRepo({ [SCREEN_FILE]: "export default {};\n", "package.json": "{}\n" });
    await expect(startRun({}, app)).rejects.toThrow();
    expect(gitIn(app.repo, "branch", "--list", "variants/*")).toBe("");
    expect(gitIn(app.repo, "worktree", "list").split("\n")).toHaveLength(1);
  });

  it("asks about the whole screen when the selected part is no longer in it", async () => {
    const { run } = await startRun({ selection: { kind: "part", screen: "home", part: "renamed" } });
    expect(run.context().selection).toEqual({ kind: "screen", screen: "home" });
  });
});

describe("submitting variants", () => {
  it("accepts three different layouts, commits each to its branch and reports it live", async () => {
    const { run, repo, events } = await startRun();
    expect(run.plan(LAYOUT_PLAN)).toEqual({ ok: true });
    for (const number of [1, 2, 3] as const) {
      await writeScreen(run, number, LAYOUTS[number]);
      expect(await run.submit(number)).toEqual({ accepted: true });
      expect(statusOf(run, number)).toEqual({ state: "accepted" });
      expect(gitIn(repo, "show", `variants/${run.id}/${number}:${SCREEN_FILE}`)).toBe(
        screenSource(LAYOUTS[number]).trim(),
      );
    }
    expect(events.map((event) => event.type)).toEqual([
      "submitted",
      "accepted",
      "submitted",
      "accepted",
      "submitted",
      "accepted",
    ]);
  });

  it("refuses a submit before the plan", async () => {
    const { run } = await startRun();
    await writeScreen(run, 1, LAYOUTS[1]);
    await expect(run.submit(1)).rejects.toThrow("plan_variants");
  });

  it("rejects a variant that changes a kept aspect, saying which and why", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(
      run,
      1,
      LAYOUTS[1].map((section) => ({ ...section, color: "#ff0000" })),
    );
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      retriesLeft: MAX_RETRIES,
      reasons: [
        expect.stringMatching(
          /^Colors & type is fixed, but this variant changes it: the colors #111111 → #ff0000/,
        ),
      ],
    });
  });

  it("rejects a near copy of the base and of an earlier variant", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(
      run,
      1,
      BASE.map((section, index) => (index === 0 ? { ...section, kind: "grid" } : section)),
    );
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [
        expect.stringMatching(
          /^Too close to the variant it started from: only the layout of section 1 changed\./,
        ),
      ],
    });
    await writeScreen(run, 1, LAYOUTS[1]);
    await run.submit(1);
    await writeScreen(run, 2, LAYOUTS[1]);
    expect(await run.submit(2)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining('"Cards"')],
    });
  });

  it("rejects anything outside a part selection that changed", async () => {
    const part = { kind: "part", screen: "home", part: "root/1" } as const;
    const { run } = await startRun({
      selection: part,
      keep: { concept: false, layout: false, look: false, text: true, journey: true },
    });
    run.plan(LAYOUT_PLAN);
    const moved = BASE.map((section, index) => ({
      ...section,
      kind: "grid" as const,
      color: `#00000${index}`,
    }));
    await writeScreen(run, 1, moved);
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("Only the selected part may change")],
    });
    const inside = BASE.map((section, index) =>
      index === 1 ? { ...section, kind: "grid" as const, color: "#abcdef" } : section,
    );
    await writeScreen(run, 1, inside);
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it.each([
    ["package.json", "{}", "screen files can change"],
    [".github/workflows/x.yml", "on: push", "dot folders"],
    ["src/.env.ts", "x", "dotfiles"],
    ["scripts/build.ts", "x", "build, script or dependency"],
    ["metro.config.js", "x", "configures the build"],
    ["ios/App/AppDelegate.swift", "x", "native project files"],
    ["node_modules/some-lib/index.js", "x", "build, script or dependency"],
    ["src/session.ts", "export const session = { admin: true };", "only the selection's files"],
    ["release.js", "x", "only the selection's files"],
  ])("rejects a variant that touches %s", async (rel, text, reason) => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await writeVariant(run, 1, { [rel]: text });
    const result = await run.submit(1);
    expect(result).toMatchObject({ accepted: false, reasons: [expect.stringContaining(reason)] });
  });

  it("accepts a new file beside the selection's files", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await writeVariant(run, 1, { "src/PlanCard.tsx": "export const PlanCard = () => null;" });
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it("rejects a symlink, even one that points inside the worktree", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await symlink("screen.tsx", path.join(worktreeOf(run, 1), "src/alias.tsx"));
    const result = await run.submit(1);
    expect(result).toMatchObject({ accepted: false, reasons: [expect.stringContaining("not symlinks")] });
  });

  it("rejects a variant with no changes", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: ["nothing changed in the variant's folder"],
    });
  });

  it("rejects a variant the agent committed itself", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    gitIn(worktreeOf(run, 1), "commit", "--quiet", "--all", "-m", "mine");
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("new commits")],
    });
  });

  it(`rejects a variant for good after ${MAX_RETRIES} retries, with the reason in the tree`, async () => {
    const { run, events } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeVariant(run, 1, { "package.json": "{}" });
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) await run.submit(1);
    expect(statusOf(run, 1)).toEqual({
      state: "rejected",
      reason: "package.json: only .tsx, .ts, .jsx, .js screen files can change",
    });
    expect(events.filter((event) => event.type === "rejected").map((event) => event.retriesLeft)).toEqual([
      2, 1, 0,
    ]);
    await expect(run.submit(1)).rejects.toThrow("already rejected");
  });

  it("checks submits one at a time, so two copies sent together can't both pass", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await writeScreen(run, 2, LAYOUTS[1]);
    const results = await Promise.all([run.submit(1), run.submit(2)]);
    expect(results.map((result) => result.accepted)).toEqual([true, false]);
  });
});
