import { rm } from "node:fs/promises";
import path from "node:path";
import type { Renderer } from "@codual/variants-render";
import { describe, expect, it, vi } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { askRequestSchema, type Snapshot } from "../src/api.js";
import { Previews } from "../src/server/previews.js";
import { SavedReferences } from "../src/server/saved-references.js";
import { SavesBeforeFix } from "../src/server/saves-before-fix.js";
import { emptyView } from "../src/server/screen-state.js";
import { crashOf, errorOf, selfFixOf as fixStateOf } from "../src/server/self-fix.js";
import { SelfFixes } from "../src/server/self-fixes.js";
import { Store } from "../src/server/store.js";
import { Workspace } from "../src/server/workspace.js";
import { explore, fakeFacts, fakeRenderer, fakeRuns, SCREEN_FILE } from "./helpers/fakes.js";
import { appRepo, snapshotWhere } from "./helpers/served.js";

const VARIANT = "run1/1";
const CRASH = "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).";
/** All the renderer read of the crash, as the agent gets it. */
const CRASH_DETAIL = [
  CRASH,
  "Signal: SIGTRAP, at 2026-12-04 10:00:00 -0800.",
  "StickerDeck.card(at:) (StickerDeck.swift:42)",
  "GameScreen.body.getter (GameScreen.swift:18)",
].join("\n");
const CRASHING_TEXT = "export default function PaywallScreen() { return 'crashes'; }\n";
const FIXED_TEXT = "export default function PaywallScreen() { return 'fixed'; }\n";
const NO_RUNTIME =
  'No installed iOS simulator runtime supports "iPhone 16". Install one in Xcode\'s settings.';

/** The agent run at `index`, failing the test plainly when it never started. */
function runAt<Run>(runs: readonly Run[], index: number): Run {
  const run = runs[index];
  if (run === undefined) throw new Error(`Agent run ${index + 1} never started.`);
  return run;
}

/** A renderer that fails every screen `crashes` picks, by default those whose code says `crashes`, with `error`. */
function crashingRenderer(
  error = CRASH,
  crashes = (job: unknown) => JSON.stringify(job).includes("crashes"),
): Renderer {
  const { renderer } = fakeRenderer();
  return {
    ...renderer,
    async *render(job) {
      if (!crashes(job)) return yield* renderer.render(job);
      // Only a crash comes with what was read of it.
      const detail = error === CRASH ? { crashDetail: CRASH_DETAIL } : {};
      for (const variant of job.variants) yield { variantId: variant.id, error, ...detail };
    },
  };
}

/** A workspace over the app whose previews `renderer` draws, with fake runs whose ids start with `prefix`. */
async function openWith(app: { repo: string }, workDir: string, renderer: Renderer, prefix = "run") {
  const runs = fakeRuns(app.repo, prefix);
  const workspace = await Workspace.create({
    repo: app.repo,
    workDir,
    facts: fakeFacts(),
    factsProvider: { readApp: async () => fakeFacts() },
    store: new Store(workDir),
    previews: new Previews(() => renderer, path.join(workDir, "previews")),
    references: new SavedReferences(path.join(workDir, "references")),
    startRun: runs.startRun,
    project: { name: "sample", agent: "Coding agent" },
    previewTries: { retryWaitMs: 0 },
  });
  return { workspace, ...runs };
}

const selfFixOf = (snapshot: Snapshot) => snapshot.details[VARIANT]?.selfFix;

/** The first snapshot, now or later, that `matches`. */
async function settledWhere(workspace: Workspace, matches: (snapshot: Snapshot) => boolean) {
  return matches(workspace.snapshot()) ? workspace.snapshot() : snapshotWhere(workspace, matches);
}

/** A workspace whose first variant was just accepted with `text` and drawn by `renderer`. */
async function acceptedWith(text: string, renderer = crashingRenderer()) {
  const app = await appRepo();
  const workDir = await tempDir();
  const opened = await openWith(app, workDir, renderer);
  await opened.workspace.ask(askRequestSchema.parse(explore(2)));
  await runAt(opened.runs, 0).accept(1, { [SCREEN_FILE]: text });
  return { app, workDir, ...opened };
}

const branchAt = (repo: string, branch: string) => gitIn(repo, "rev-parse", `refs/heads/${branch}`).trim();

describe("a design that crashes when it opens", () => {
  it("starts a fix run on the design's own code with the whole crash, and shows only its line, as soon as it first crashes", async () => {
    const { app, workspace, runs } = await acceptedWith(CRASHING_TEXT);
    const fixing = await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "fixing");
    expect(selfFixOf(fixing)).toEqual({ kind: "fixing", error: CRASH });
    expect(fixing.details[VARIANT]?.screens["react-native"]?.[0]?.image).toBeNull();
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    const fix = runAt(runs, 1);
    expect(fix.request).toMatchObject({
      mode: "fix",
      count: 1,
      ask: CRASH_DETAIL,
      keep: { concept: true, layout: true, look: true, text: true, journey: true },
      baseCommit: branchAt(app.repo, "variants/run1/1"),
    });
    expect(fix.options.parent).toBe(VARIANT);
    expect(fixing.details[VARIANT]?.preview).toMatchObject({ error: CRASH, brokenIn: "design" });
    expect(JSON.stringify(fixing)).not.toContain("GameScreen.body.getter");
    expect(fixing.tree.variants.map(({ id }) => id)).not.toContain("run2/1");
    await workspace.close();
    expect(fix.closed).toBe(true);
  });

  it("puts the fix on the design's own branch and shows it as fixed once it draws", async () => {
    const { app, workspace, runs } = await acceptedWith(CRASHING_TEXT);
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    await runAt(runs, 1).accept(1, { [SCREEN_FILE]: FIXED_TEXT });
    const fixedCommit = branchAt(app.repo, "variants/run2/1");
    runAt(runs, 1).finish();
    const fixed = await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "fixed");
    expect(selfFixOf(fixed)).toEqual({ kind: "fixed", tries: 1 });
    expect(fixed.details[VARIANT]?.preview).toEqual({ phase: "ready" });
    expect(branchAt(app.repo, "variants/run1/1")).toBe(fixedCommit);
    expect(gitIn(app.repo, "branch", "--list", "variants/run2/*").trim()).toBe("");
    expect(runs).toHaveLength(2);
    await workspace.close();
  });

  it("only says a fixed design stopped working when it crashes again later, and starts no run", async () => {
    let isAllCrashing = false;
    const switching = crashingRenderer(
      CRASH,
      (job) => isAllCrashing || JSON.stringify(job).includes("crashes"),
    );
    const { app, workDir, workspace, runs } = await acceptedWith(CRASHING_TEXT, switching);
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    await runAt(runs, 1).accept(1, { [SCREEN_FILE]: FIXED_TEXT });
    runAt(runs, 1).finish();
    await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "fixed");
    await workspace.close();
    await rm(path.join(workDir, "previews"), { recursive: true });
    isAllCrashing = true;
    const reopened = await openWith(app, workDir, switching, "again");
    const stopped = await settledWhere(
      reopened.workspace,
      (snapshot) => selfFixOf(snapshot)?.kind === "stoppedWorking",
    );
    expect(stopped.details[VARIANT]?.preview).toMatchObject({ error: CRASH, brokenIn: "design" });
    expect(reopened.runs).toHaveLength(0);
    await reopened.workspace.close();
  });

  it("puts only the crash's line in what a pull request says, never what was read of it", () => {
    const view = {
      image: null,
      regions: [],
      seconds: null,
      previewFailed: true,
      previewReason: CRASH,
      fixRuns: null,
      crashDetail: CRASH_DETAIL,
      appRevision: null,
      fixCommit: null,
    };
    expect(crashOf(view)).toBe(CRASH);
  });

  it("starts no agent once closed while it was still finding the design's branch", async () => {
    let foundBranch = (_found: { branch: string; commit: string }) => {};
    const startRun = vi.fn();
    const fixes = new SelfFixes({
      repo: "/app",
      branchOf: () => new Promise((resolve) => (foundBranch = resolve)),
      startRun,
      redraw: async () => undefined,
      changed: () => undefined,
      fail: () => undefined,
    });
    const view = {
      image: null,
      regions: [],
      seconds: null,
      previewFailed: true,
      previewReason: CRASH,
      fixRuns: null,
      crashDetail: null,
      appRevision: null,
      fixCommit: null,
    };
    const screen = { id: "home", name: "Home", file: "Home.swift", framework: "swiftui" } as const;
    fixes.start({ key: "home/run1/1", screen, variantId: VARIANT, view }, "you");
    const closing = fixes.close();
    foundBranch({ branch: "variants/run1/1", commit: "abc" });
    await closing;
    expect(startRun).not.toHaveBeenCalled();
  });

  it("says the branch saved without the fix still has the crash, until it's saved again with it", async () => {
    const { workspace, runs } = await acceptedWith(CRASHING_TEXT);
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    await workspace.use(VARIANT);
    const branch = workspace.snapshot().saved[VARIANT];
    await runAt(runs, 1).accept(1, { [SCREEN_FILE]: FIXED_TEXT });
    runAt(runs, 1).finish();
    const stale = await settledWhere(workspace, (snapshot) => {
      const selfFix = selfFixOf(snapshot);
      return selfFix?.kind === "fixed" && selfFix.unfixedCopy !== undefined;
    });
    expect(selfFixOf(stale)).toEqual({ kind: "fixed", tries: 1, unfixedCopy: { kind: "branch", branch } });
    await workspace.undoUse(VARIANT);
    await workspace.use(VARIANT);
    expect(workspace.snapshot().saved[VARIANT]).toBe(branch);
    const current = await settledWhere(workspace, (snapshot) => {
      const selfFix = selfFixOf(snapshot);
      return selfFix?.kind === "fixed" && selfFix.unfixedCopy === undefined;
    });
    expect(selfFixOf(current)).toEqual({ kind: "fixed", tries: 1 });
    await workspace.close();
  });

  it("goes by what each saved branch holds, however late its save finished", async () => {
    const { repo, baseCommit } = await appRepo();
    const tree = gitIn(repo, "rev-parse", `${baseCommit}^{tree}`).trim();
    const fixCommit = gitIn(repo, "commit-tree", tree, "-p", baseCommit, "-m", "Fix").trim();
    gitIn(repo, "branch", "design/without-fix", baseCommit);
    gitIn(repo, "branch", "design/with-fix", fixCommit);
    const state = {
      screens: {
        home: {
          views: { late: { fixCommit }, current: { fixCommit } },
          saved: { late: "design/without-fix", current: "design/with-fix" },
        },
      },
    } as never;
    const changed = vi.fn();
    const saves = new SavesBeforeFix(repo, changed);
    await saves.readAgain(state);
    expect([saves.has("home", "late"), saves.has("home", "current")]).toEqual([true, false]);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("tries twice by itself, undoing each fix that still crashes, then only Fix it starts another run", async () => {
    const { app, workspace, runs } = await acceptedWith(CRASHING_TEXT);
    const original = branchAt(app.repo, "variants/run1/1");
    const stillCrashing = { [SCREEN_FILE]: CRASHING_TEXT.replace("crashes", "crashes again") };
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    await runAt(runs, 1).accept(1, stillCrashing);
    runAt(runs, 1).finish();
    await vi.waitFor(() => expect(runs).toHaveLength(3));
    expect(selfFixOf(workspace.snapshot())?.kind).toBe("fixing");
    expect(runAt(runs, 2).request).toMatchObject({ baseCommit: original, ask: CRASH_DETAIL });
    await runAt(runs, 2).accept(1, stillCrashing);
    runAt(runs, 2).finish();
    const gaveUp = await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "gaveUp");
    expect(selfFixOf(gaveUp)).toEqual({ kind: "gaveUp" });
    expect(gaveUp.details[VARIANT]?.preview).toEqual({
      phase: "failed",
      reason: "This design crashed when it opened.",
      error: CRASH,
      brokenIn: "design",
    });
    expect(branchAt(app.repo, "variants/run1/1")).toBe(original);
    expect(runs).toHaveLength(3);

    await workspace.fixDesign(VARIANT);
    await vi.waitFor(() => expect(runs).toHaveLength(4));
    expect(runAt(runs, 3).request.baseCommit).toBe(original);
    await runAt(runs, 3).accept(1, stillCrashing);
    runAt(runs, 3).finish();
    await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "gaveUp");
    expect(branchAt(app.repo, "variants/run1/1")).toBe(original);
    await workspace.close();
  });

  it("only says a design that previewed before stopped working, and Fix it starts one run", async () => {
    let isCrashing = false;
    const crashing = crashingRenderer();
    const { renderer: drawing } = fakeRenderer();
    const switching: Renderer = {
      ...drawing,
      render: (job) => (isCrashing ? crashing : drawing).render(job),
    };
    const { workDir, app, workspace } = await acceptedWith(CRASHING_TEXT, switching);
    await settledWhere(workspace, (snapshot) => snapshot.details[VARIANT]?.preview?.phase === "ready");
    await workspace.close();
    // A lost picture is drawn again on open, as it is after the renderers change.
    await rm(path.join(workDir, "previews"), { recursive: true });
    isCrashing = true;
    const reopened = await openWith(app, workDir, switching, "again");
    const stopped = await settledWhere(
      reopened.workspace,
      (snapshot) => selfFixOf(snapshot)?.kind === "stoppedWorking",
    );
    expect(selfFixOf(stopped)).toEqual({ kind: "stoppedWorking" });
    expect(stopped.details[VARIANT]?.screens["react-native"]?.[0]?.image).toBeNull();
    expect(reopened.runs).toHaveLength(0);
    await reopened.workspace.fixDesign(VARIANT);
    expect(selfFixOf(reopened.workspace.snapshot())?.kind).toBe("fixing");
    await expect(reopened.workspace.fixDesign(VARIANT)).rejects.toThrow("isn't one Fix it can repair");
    await vi.waitFor(() => expect(reopened.runs).toHaveLength(1));
    runAt(reopened.runs, 0).finish();
    await settledWhere(reopened.workspace, (snapshot) => selfFixOf(snapshot)?.kind === "stoppedWorking");
    expect(reopened.runs).toHaveLength(1);
    await reopened.workspace.close();
  });

  it("starts no fix when the preview failed for a reason that isn't the design's", async () => {
    const { workspace, runs } = await acceptedWith(CRASHING_TEXT, crashingRenderer(NO_RUNTIME));
    const failed = await settledWhere(
      workspace,
      (snapshot) => snapshot.details[VARIANT]?.preview?.phase === "failed",
    );
    expect(failed.details[VARIANT]?.preview).toEqual({
      phase: "failed",
      reason: "Previews need an iOS simulator runtime. Install one in Xcode's settings.",
    });
    expect(selfFixOf(failed)).toBeUndefined();
    expect(runs).toHaveLength(1);
    await workspace.close();
  });
});

describe("a design that doesn't build", () => {
  const ERROR = "Paywall.tsx:3:5: cannot find 'PlanRow'";
  const ERRORS = `${ERROR}\nPaywall.tsx:9:1: expected '}'`;

  it("shows every error and waits for Fix it, which gives them to the agent", async () => {
    const { workspace, runs } = await acceptedWith(CRASHING_TEXT, crashingRenderer(ERRORS));
    const failed = await settledWhere(
      workspace,
      (snapshot) => snapshot.details[VARIANT]?.preview?.phase === "failed",
    );
    expect(failed.details[VARIANT]?.preview).toEqual({
      phase: "failed",
      reason: "This design's code doesn't build.",
      error: ERRORS,
      brokenIn: "design",
    });
    expect(selfFixOf(failed)).toBeUndefined();
    expect(runs).toHaveLength(1);
    await workspace.fixDesign(VARIANT);
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    expect(selfFixOf(workspace.snapshot())).toEqual({ kind: "fixing", error: ERRORS });
    expect(runAt(runs, 1).request).toMatchObject({ mode: "fix", ask: ERRORS });
    await runAt(runs, 1).accept(1, { [SCREEN_FILE]: FIXED_TEXT });
    runAt(runs, 1).finish();
    const fixed = await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "fixed");
    expect(fixed.details[VARIANT]?.preview).toEqual({ phase: "ready" });
    await workspace.close();
  });

  it("undoes a fix that still doesn't build, and offers Fix it again", async () => {
    const { app, workspace, runs } = await acceptedWith(CRASHING_TEXT, crashingRenderer(ERRORS));
    await settledWhere(workspace, (snapshot) => snapshot.details[VARIANT]?.preview?.phase === "failed");
    const own = branchAt(app.repo, "variants/run1/1");
    await workspace.fixDesign(VARIANT);
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    await runAt(runs, 1).accept(1, { [SCREEN_FILE]: `${CRASHING_TEXT}// still\n` });
    runAt(runs, 1).finish();
    const gaveUp = await settledWhere(workspace, (snapshot) => selfFixOf(snapshot)?.kind === "gaveUp");
    expect(gaveUp.details[VARIANT]?.preview).toMatchObject({ error: ERRORS, brokenIn: "design" });
    expect(branchAt(app.repo, "variants/run1/1")).toBe(own);
    await workspace.close();
  });

  it("offers no Fix it when the app itself doesn't build, and says where", async () => {
    const said = "Codual couldn't build the app: Garden/PlantStore.swift:3:5: error: cannot find 'Nope'";
    const { workspace } = await acceptedWith(CRASHING_TEXT, crashingRenderer(said));
    const failed = await settledWhere(
      workspace,
      (snapshot) => snapshot.details[VARIANT]?.preview?.phase === "failed",
    );
    expect(failed.details[VARIANT]?.preview).toEqual({
      phase: "failed",
      reason: "Your app doesn't build.",
      error: "Garden/PlantStore.swift:3:5: error: cannot find 'Nope'",
      brokenIn: "app",
    });
    await expect(workspace.fixDesign(VARIANT)).rejects.toThrow("isn't one Fix it can repair");
    await workspace.close();
  });

  it("shows only the line of a crash as the app started, never what was read of it", () => {
    const started = "The app crashed as it started: SIGABRT.";
    const view = { ...emptyView(), previewFailed: true, previewReason: started, crashDetail: CRASH_DETAIL };
    expect(errorOf(view)).toBe(started);
  });

  it("isn't said to be fixed when the agent's run changed nothing and it draws later", () => {
    const image = { file: "a.png", seconds: 1 };
    const view = { ...emptyView(), image, fixRuns: { startedBy: "you" as const, count: 1 } };
    expect(fixStateOf(view, undefined, undefined)).toBeUndefined();
    expect(fixStateOf({ ...view, fixCommit: "abc" }, undefined, undefined)).toEqual({
      kind: "fixed",
      tries: 1,
    });
  });
});
