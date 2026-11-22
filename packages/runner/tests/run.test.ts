import { existsSync } from "node:fs";
import { readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_RETRIES, type Plan } from "../src/index.js";
import { nodeAgent, SERVER } from "./helpers/agent.js";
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
import { BASE, factsOf, rootTree, SCREEN_FILE, type Section, screenSource } from "./helpers/screen.js";

describe("creating a run", () => {
  it("gives each variant its own branch and worktree at the base commit", async () => {
    const { run, repo, baseCommit } = await startRun();
    for (const number of [1, 2, 3] as const) {
      expect(gitIn(worktreeOf(run, number), "rev-parse", "HEAD")).toBe(baseCommit);
      expect(gitIn(repo, "rev-parse", `variance/${run.id}/${number}`)).toBe(baseCommit);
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
    const app = await appRepo();
    await expect(
      startRun({ selection: { kind: "part", screen: "home", part: "missing" } }, app),
    ).rejects.toThrow('no part "missing"');
    expect(gitIn(app.repo, "branch", "--list", "variance/*")).toBe("");
    expect(gitIn(app.repo, "worktree", "list").split("\n")).toHaveLength(1);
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
      expect(gitIn(repo, "show", `variance/${run.id}/${number}:${SCREEN_FILE}`)).toBe(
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
      reasons: [expect.stringMatching(/^Keep holds Colors & type, but colors: #111111 → #ff0000/)],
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
      reasons: [expect.stringContaining("too close to the app as it is")],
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
      keep: { layout: false, look: false, text: true, journey: true },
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

describe("the number of variants", () => {
  it("makes as many variants as the run asks for, and no more", async () => {
    const { run } = await startRun({ count: 2 });
    expect(run.tree.variants.filter((variant) => variant.parent === "root")).toHaveLength(2);
    expect(run.context().count).toBe(2);
    expect(run.plan(LAYOUT_PLAN)).toEqual({
      ok: false,
      problems: ["Plan exactly 2 directions, one per variant."],
    });
    await expect(run.submit(3)).rejects.toThrow("There is no variant 3.");
  });

  it("refines with one variant that changes a single word, when Text isn't fixed", async () => {
    const { run } = await startRun({
      count: 1,
      keep: { layout: true, look: true, text: false, journey: true },
    });
    const refine: Plan["directions"][number] = {
      label: "Warmer",
      choices: [{ aspect: "text", name: "headline", value: "Hello" }],
    };
    expect(run.plan({ directions: [refine] })).toEqual({ ok: true });
    await writeScreen(
      run,
      1,
      BASE.map((section, index) => (index === 0 ? { ...section, text: "Hello" } : section)),
    );
    expect(await run.submit(1)).toEqual({ accepted: true });
  });

  it("rejects a refine that changes nothing, and still holds Keep", async () => {
    const { run } = await startRun({
      count: 1,
      keep: { layout: true, look: true, text: false, journey: true },
    });
    run.plan({
      directions: [{ label: "Warmer", choices: [{ aspect: "text", name: "headline", value: "Hi" }] }],
    });
    const sameFacts = `export default ${JSON.stringify(factsOf(BASE), null, 2)};\n`;
    await writeVariant(run, 1, { [SCREEN_FILE]: sameFacts });
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("the same as the variant it refines")],
    });
    await writeScreen(
      run,
      1,
      BASE.map((section) => ({ ...section, color: "#ff0000" })),
    );
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringMatching(/^Keep holds Colors & type/)],
    });
  });

  it("refuses more variants than a run can make", async () => {
    await expect(startRun({ count: 6 })).rejects.toThrow();
  });
});

describe("a screen whose layout couldn't be read", () => {
  it("accepts a new look with the layout held, and says the layout wasn't checked", async () => {
    const unread = (sections: readonly Section[]) =>
      `export default ${JSON.stringify({ ...factsOf(sections), layoutUnavailable: true })};\n`;
    const app = await tempRepo({ [SCREEN_FILE]: unread(BASE), "package.json": "{}\n" });
    const keep = { layout: true, look: false, text: true, journey: true };
    const { run } = await startRun({ count: 1, keep }, app);
    run.plan({
      directions: [{ label: "Red", choices: [{ aspect: "look", name: "palette", value: "red" }] }],
    });
    await writeVariant(run, 1, {
      [SCREEN_FILE]: unread(BASE.map((section) => ({ ...section, color: "#ff0000" }))),
    });
    expect(await run.submit(1)).toEqual({
      accepted: true,
      note: "Layout couldn't be checked on this screen.",
    });
  });

  it("rejects a part's variant whose layout can't be read, since the rest can't be checked", async () => {
    const part = { kind: "part", screen: "home", part: "root/1" } as const;
    const { run } = await startRun({
      selection: part,
      keep: { layout: false, look: false, text: false, journey: true },
    });
    run.plan(LAYOUT_PLAN);
    const unread = {
      ...factsOf(BASE.map((section) => ({ ...section, text: "Changed" }))),
      layoutUnavailable: true,
    };
    await writeVariant(run, 1, { [SCREEN_FILE]: `export default ${JSON.stringify(unread)};\n` });
    expect(await run.submit(1)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining("couldn't read the variant's layout")],
    });
  });
});

describe("labels", () => {
  it("puts the plan's labels in the tree and shows earlier runs' labels in the context", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    expect(run.tree.variants.map((variant) => variant.label)).toEqual([undefined, "Cards", "Tabs", "Form"]);
    const app = await appRepo();
    const tree = {
      ...rootTree(),
      variants: [...rootTree().variants, { ...run.tree.variants[1]!, parent: "root" }],
    };
    const { run: next } = await startRun({}, app, tree);
    expect(next.context().earlierLabels).toEqual(["Cards"]);
  });
});

describe("closing a run", () => {
  it("removes the agent's config files and keeps its log", async () => {
    const { run } = await startRun();
    const agent = nodeAgent("console.log('done')");
    await run.startAgent(agent, SERVER).done;
    await run.close();
    expect(existsSync(path.join(run.dir, "config/fake.json"))).toBe(false);
    expect(existsSync(path.join(run.dir, "agent.log"))).toBe(true);
  });

  it("refuses submits once closed", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await run.close();
    await expect(run.submit(1)).rejects.toThrow("closed");
  });

  it("removes every worktree and keeps only accepted variants' branches", async () => {
    const { run, repo } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await run.submit(1);
    await run.close();
    expect([1, 2, 3].map((number) => existsSync(path.join(run.dir, `variant-${number}`)))).toEqual([
      false,
      false,
      false,
    ]);
    expect(gitIn(repo, "branch", "--list", "variance/*", "--format=%(refname:short)")).toBe(
      `variance/${run.id}/1`,
    );
  });
});
