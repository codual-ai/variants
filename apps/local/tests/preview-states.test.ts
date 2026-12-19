import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Platform } from "@codual/variants-core";
import { HostBusyError, type Renderer } from "@codual/variants-render";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { askRequestSchema, type Snapshot } from "../src/api.js";
import { TOOK_TOO_LONG } from "../src/server/preview-failure.js";
import { type PreviewJob, Previews, RENDER_VERSION, type RendererHooks } from "../src/server/previews.js";
import { SavedReferences } from "../src/server/saved-references.js";
import { Store } from "../src/server/store.js";
import { Workspace } from "../src/server/workspace.js";
import { explore, fakeFacts, fakeRenderer, fakeRuns, SCREEN_FILE } from "./helpers/fakes.js";
import { appRepo, openWorkspace, snapshotWhere } from "./helpers/served.js";

const VARIANT = "run1/1";
const VARIANT_TEXT = "export default function PaywallScreen() { return 'warm'; }\n";

const phaseOf = (snapshot: Snapshot, id = VARIANT) => snapshot.details[id]?.preview?.phase;

/** The first snapshot, now or later, that `matches`. */
async function settledWhere(workspace: Workspace, matches: (snapshot: Snapshot) => boolean) {
  return matches(workspace.snapshot()) ? workspace.snapshot() : snapshotWhere(workspace, matches);
}

/** A workspace with one accepted variant whose saved picture was lost, as when Codual stopped mid-draw. */
const savedWithoutPicture = () =>
  savedWith((view) => {
    view.image = null;
  });

interface SavedView {
  image: unknown;
  previewFailed?: boolean;
}

/** A workspace with one accepted variant, its saved view changed by `change`. */
async function savedWith(change: (view: SavedView) => void) {
  const app = await appRepo();
  const workDir = await tempDir();
  const first = await openWorkspace(app, workDir);
  await first.workspace.ask(askRequestSchema.parse(explore(2)));
  const drawn = snapshotWhere(first.workspace, (snapshot) => phaseOf(snapshot) === "ready");
  await first.runs[0]!.accept(1, { [SCREEN_FILE]: VARIANT_TEXT });
  await drawn;
  first.runs[0]!.finish();
  await settledWhere(first.workspace, (snapshot) => snapshot.asks[0]?.seconds !== null);
  await first.workspace.close();
  await changeSaved(workDir, change);
  return { app, workDir };
}

/** Changes the variant's view in the saved workspace, which must be closed. */
async function changeSaved(workDir: string, change: (view: SavedView) => void) {
  const file = path.join(workDir, "workspace.json");
  const saved = JSON.parse(await readFile(file, "utf8"));
  for (const screen of Object.values<{ views: Record<string, SavedView> }>(saved.screens)) {
    const view = screen.views[VARIANT];
    if (view !== undefined) change(view);
  }
  await writeFile(file, JSON.stringify(saved));
}

describe("previews that never finished", () => {
  it("draws again, on open, a ready variant saved with no picture", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const { workspace } = await openWorkspace(app, workDir);
    const ready = await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    expect(ready.details[VARIANT]?.screens["react-native"]?.[0]?.image).not.toBeNull();
  });

  it("draws again, once, a picture saved by an older version of the renderers", async () => {
    const { app, workDir } = await savedWith((view) => {
      const { drawnBy: _drawnBy, ...older } = view.image as { drawnBy?: number };
      view.image = older;
    });
    const { workspace } = await openWorkspace(app, workDir);
    await snapshotWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    await workspace.close();
    const saved = JSON.parse(await readFile(path.join(workDir, "workspace.json"), "utf8"));
    const view = Object.values<{ views: Record<string, { image: { drawnBy?: number } }> }>(saved.screens)
      .map((screen) => screen.views[VARIANT])
      .find((each) => each !== undefined);
    expect(view?.image.drawnBy).toBe(RENDER_VERSION);
  });

  it("draws a SwiftUI variant again, on open, once the app's files change, whether it was drawn or failed", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const facts = fakeFacts();
    const swiftui = {
      ...facts,
      screens: () => facts.screens().map((each) => ({ ...each, framework: "swiftui" as const })),
    };
    const variantJobs = async () => {
      const { workspace, jobs } = await openWorkspace(app, workDir, swiftui);
      await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
      await workspace.close();
      return jobs.filter((job) => Object.values(job.files).includes(VARIANT_TEXT)).length;
    };
    expect(await variantJobs()).toBe(1);
    expect(await variantJobs()).toBe(0);
    await writeFile(path.join(app.repo, "README.md"), "Changed\n");
    expect(await variantJobs()).toBe(1);
    await changeSaved(workDir, (view) => {
      view.previewFailed = true;
      view.image = null;
    });
    await writeFile(path.join(app.repo, "README.md"), "Fixed now\n");
    expect(await variantJobs()).toBe(1);
  });

  it("builds the app and draws its pictures again when Rebuild app is pressed, with no file changed", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const facts = fakeFacts();
    const screens = () => facts.screens().map((each) => ({ ...each, framework: "swiftui" as const }));
    const { workspace, jobs } = await openWorkspace(app, workDir, { ...facts, screens });
    const areDrawn = (snapshot: Snapshot) =>
      phaseOf(snapshot) === "ready" && phaseOf(snapshot, "original") === "ready";
    await settledWhere(workspace, areDrawn);
    const before = jobs.length;
    const builtBefore = jobs.at(-1)?.app?.revision;
    await workspace.rebuildApp();
    const rebuilding = workspace.snapshot();
    expect(areDrawn(rebuilding)).toBe(false);
    expect(rebuilding.details.original?.screens.ios?.[0]?.image).toBeNull();
    await settledWhere(workspace, areDrawn);
    const again = jobs.slice(before);
    expect(again.some((job) => Object.values(job.files).includes(VARIANT_TEXT))).toBe(true);
    expect(new Set(again.map((job) => job.app?.revision)).size).toBe(1);
    expect(again[0]?.app?.revision).not.toBe(builtBefore);
  });

  it("draws a preview again when Rebuild app is pressed while it's being drawn", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const facts = fakeFacts();
    const screens = () => facts.screens().map((each) => ({ ...each, framework: "swiftui" as const }));
    const { renderer } = fakeRenderer();
    const revisions: (string | undefined)[] = [];
    let finishFirst = () => {};
    const slow: Renderer = {
      ...renderer,
      async *render(job) {
        revisions.push(job.app?.revision);
        if (revisions.length === 1)
          await new Promise<void>((resolve) => {
            finishFirst = resolve;
          });
        yield* renderer.render(job);
      },
    };
    const { workspace } = await openWorkspace(app, workDir, { ...facts, screens }, undefined, {
      renderer: slow,
    });
    await vi.waitFor(() => expect(revisions).toHaveLength(1));
    await workspace.rebuildApp();
    finishFirst();
    // The one being drawn, then both designs in the app as rebuilt.
    await vi.waitFor(() => expect(revisions).toHaveLength(3));
    expect(revisions[1]).not.toBe(revisions[0]);
    expect(revisions[2]).toBe(revisions[1]);
  });

  it("draws the open screen again by itself once an app that didn't build is changed", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const facts = fakeFacts();
    const screens = () => facts.screens().map((each) => ({ ...each, framework: "swiftui" as const }));
    const { renderer } = fakeRenderer();
    let isBuilding = false;
    const buildingApp: Renderer = {
      ...renderer,
      async *render(job) {
        if (isBuilding) return yield* renderer.render(job);
        const error = "Codual couldn't build the app: App.swift:3:5: error: cannot find 'Nope' in scope";
        for (const { id } of job.variants) yield { variantId: id, error };
      },
    };
    const workspace = await Workspace.create({
      repo: app.repo,
      workDir,
      facts: { ...facts, screens },
      factsProvider: { readApp: async () => facts },
      store: new Store(workDir),
      previews: new Previews(() => buildingApp, path.join(workDir, "previews")),
      references: new SavedReferences(path.join(workDir, "references")),
      startRun: fakeRuns(app.repo, "again").startRun,
      project: { name: "sample", agent: "Coding agent" },
    });
    const failed = await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "failed");
    expect(failed.details[VARIANT]?.preview).toMatchObject({ brokenIn: "app" });
    isBuilding = true;
    await writeFile(path.join(app.repo, "App.swift"), "Fixed\n");
    const drawn = (id: string) => (snapshot: Snapshot) => phaseOf(snapshot, id) === "ready";
    await settledWhere(workspace, drawn(VARIANT));
    await settledWhere(workspace, drawn("original"));
    await workspace.close();
  }, 15_000);

  it("says a redraw failed, rather than show the picture from before the app changed, and tries it once", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const facts = fakeFacts();
    const screens = () => facts.screens().map((each) => ({ ...each, framework: "swiftui" as const }));
    const { workspace } = await openWorkspace(app, workDir, { ...facts, screens });
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    await workspace.close();
    await writeFile(path.join(app.repo, "README.md"), "Changed\n");
    const withChanges = vi.fn(async () => {
      throw new Error("Codual can't read this screen's code.");
    });
    for (const _open of ["after the change", "again"]) {
      const opened = await openWorkspace(app, workDir, { ...facts, screens, withChanges });
      const failed = await settledWhere(opened.workspace, (snapshot) => phaseOf(snapshot) === "failed");
      expect(failed.details[VARIANT]?.screens.ios?.[0]?.image).toBeNull();
      await opened.workspace.close();
    }
    expect(withChanges).toHaveBeenCalledTimes(1);
  });

  it("fails the preview, saying why, when its code can't be read", async () => {
    const { app, workDir } = await savedWithoutPicture();
    const facts = {
      ...fakeFacts(),
      withChanges: async () => {
        throw new Error("Codual can't read this screen's code.\nat line 3");
      },
    };
    const { workspace } = await openWorkspace(app, workDir, facts);
    const failed = await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "failed");
    expect(failed.details[VARIANT]?.preview).toEqual({
      phase: "failed",
      reason: "Codual can't read this screen's code yet.",
    });
    expect(failed.details[VARIANT]?.screens["react-native"]?.[0]?.image).toBeNull();
    expect(failed.error).toBeNull();
  });

  it("says a preview is in line, then drawing, while it waits for the one before it", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { renderer } = fakeRenderer();
    let finishCurrent = () => {};
    let renders = 0;
    const slow: Renderer = {
      ...renderer,
      async *render(job) {
        renders += 1;
        await new Promise<void>((resolve) => {
          finishCurrent = resolve;
        });
        yield* renderer.render(job);
      },
    };
    const runs = fakeRuns(app.repo);
    const workspace = await Workspace.create({
      repo: app.repo,
      workDir,
      facts: fakeFacts(),
      factsProvider: { readApp: async () => fakeFacts() },
      store: new Store(workDir),
      previews: new Previews(() => slow, path.join(workDir, "previews")),
      references: new SavedReferences(path.join(workDir, "references")),
      startRun: runs.startRun,
      project: { name: "sample", agent: "Coding agent" },
    });
    try {
      const drawing = await settledWhere(
        workspace,
        (snapshot) => phaseOf(snapshot, "original") === "drawing",
      );
      expect(drawing.details.original?.preview).toMatchObject({
        phase: "drawing",
        startedAt: expect.any(Number),
      });
      await workspace.ask(askRequestSchema.parse(explore(2)));
      await runs.runs[0]!.accept(1, { [SCREEN_FILE]: VARIANT_TEXT });
      const waiting = await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "waiting");
      expect(waiting.details[VARIANT]?.preview).toMatchObject({
        phase: "waiting",
        position: 1,
        step: { name: "waiting" },
      });
      finishCurrent();
      await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "drawing");
      await vi.waitFor(() => expect(renders).toBe(2));
      finishCurrent();
      await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    } finally {
      runs.runs[0]?.finish();
      finishCurrent();
      await workspace.close();
    }
  });

  it.each([
    ["drawing", "waiting"],
    ["building", "building"],
  ] as const)("while the renderer is %s for a background preview, says it's %s", async (step, said) => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { renderer } = fakeRenderer();
    let finish = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const previews = new Previews(
      (_platform, { onStep }) => {
        const slow: Renderer = {
          ...renderer,
          async *render(job) {
            onStep(step);
            await finished;
            yield* renderer.render(job);
          },
        };
        return slow;
      },
      path.join(workDir, "previews"),
    );
    const background = previews.render({
      screen: "Other.tsx#Other",
      component: "Other",
      device: "iPhone 16",
      platform: "react-native",
      entry: "Other.tsx",
      files: { "Other.tsx": "export default function Other() {}" },
    });
    await vi.waitFor(() => expect(previews.step("react-native")?.startedAt).toBeLessThan(Date.now()));
    const runs = fakeRuns(app.repo);
    const workspace = await Workspace.create({
      repo: app.repo,
      workDir,
      facts: fakeFacts(),
      factsProvider: { readApp: async () => fakeFacts() },
      store: new Store(workDir),
      previews,
      references: new SavedReferences(path.join(workDir, "references")),
      startRun: runs.startRun,
      project: { name: "sample", agent: "Coding agent" },
    });
    try {
      const drawing = await settledWhere(
        workspace,
        (snapshot) => phaseOf(snapshot, "original") === "drawing",
      );
      expect(drawing.details.original?.preview).toMatchObject({ step: { name: said } });
    } finally {
      finish();
      await background;
      await workspace.close();
    }
  });

  it("fails a preview that never settles once its time runs out, and starts the renderer afresh", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const made: Renderer[] = [];
    const previews = new Previews(
      () => {
        const { renderer } = fakeRenderer();
        const stuck: Renderer = {
          ...renderer,
          render: () =>
            (async function* () {
              await new Promise(() => {});
            })(),
        };
        made.push(stuck);
        return stuck;
      },
      path.join(workDir, "previews"),
    );
    const workspace = await Workspace.create({
      repo: app.repo,
      workDir,
      facts: fakeFacts(),
      factsProvider: { readApp: async () => fakeFacts() },
      store: new Store(workDir),
      previews,
      references: new SavedReferences(path.join(workDir, "references")),
      startRun: fakeRuns(app.repo).startRun,
      project: { name: "sample", agent: "Coding agent" },
      // The budget now also covers reading the code, so it leaves room for that before the render hangs.
      previewTries: { budgetMs: 1_000 },
    });
    try {
      const failed = await settledWhere(workspace, (snapshot) => phaseOf(snapshot, "original") === "failed");
      expect(failed.details.original?.preview).toEqual({ phase: "failed", reason: TOOK_TOO_LONG });
      expect(made[0]?.stop).toHaveBeenCalled();
    } finally {
      await workspace.close();
    }
  });
});

describe("the simulator", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function jobFor(platform: Platform): Promise<PreviewJob> {
    return {
      screen: "home",
      platform,
      entry: "Home.tsx",
      component: "default",
      files: { "Home.tsx": `// ${Math.random()}` },
      device: "iPhone 16",
    };
  }

  it("lets the simulator go after a while with nothing to draw, and starts again for the next preview", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { renderer } = fakeRenderer();
    const previews = new Previews(() => renderer, path.join(await tempDir(), "previews"), 90_000);
    expect((await previews.render(await jobFor("react-native"))).ok).toBe(true);
    await vi.advanceTimersByTimeAsync(89_000);
    expect(renderer.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(renderer.stop).toHaveBeenCalledTimes(1);
    expect((await previews.render(await jobFor("react-native"))).ok).toBe(true);
    expect(renderer.start).toHaveBeenCalledTimes(2);
    await previews.stop();
  });

  it("waits for the simulator to be let go before starting again, and before stopping", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { renderer } = fakeRenderer();
    const events: string[] = [];
    let letGo = () => {};
    const released = new Promise<void>((resolve) => {
      letGo = resolve;
    });
    vi.mocked(renderer.stop).mockImplementation(async () => {
      await released;
      events.push("stopped");
    });
    vi.mocked(renderer.start).mockImplementation(async () => {
      events.push("started");
    });
    const previews = new Previews(() => renderer, path.join(await tempDir(), "previews"), 90_000);
    expect((await previews.render(await jobFor("react-native"))).ok).toBe(true);
    await vi.advanceTimersByTimeAsync(90_000);
    const drawing = previews.render(await jobFor("react-native"));
    let isStopped = false;
    const stopped = previews.stop().then(() => {
      isStopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual(["started"]);
    expect(isStopped).toBe(false);
    letGo();
    await Promise.all([stopped, drawing]);
    // The renderer waiting its turn was stopped with the rest, so it never starts untracked.
    expect(events.filter((event) => event === "started")).toHaveLength(1);
    expect(events.indexOf("stopped")).toBe(1);
  });

  it("restarts only its own started, idle renderer, never one still starting or waiting for another window", async () => {
    const { renderer } = fakeRenderer();
    let letGo = () => {};
    const waiting = (hooks: RendererHooks): Renderer => ({
      ...renderer,
      start: vi.fn(async () => {
        hooks.onLockWait();
        await new Promise<void>((resolve) => {
          letGo = resolve;
        });
      }),
    });
    const previews = new Previews(
      (_platform, hooks) => waiting(hooks),
      path.join(await tempDir(), "previews"),
    );
    await previews.restart("ios");
    expect(renderer.stop).not.toHaveBeenCalled();
    const readying = previews.ready("ios");
    await vi.waitFor(() => expect(previews.isBlocked("ios")).toBe(true));
    await previews.restart("ios");
    expect(renderer.stop).not.toHaveBeenCalled();
    letGo();
    expect(await readying).toBe(true);
    await previews.restart("ios");
    expect(renderer.stop).toHaveBeenCalledTimes(1);
  });

  it("says it is waiting while another Codual window holds the simulator, then fails in the renderer's words", async () => {
    const { renderer } = fakeRenderer();
    const busyError = "Another Codual preview host (process 1) is still using it.";
    let giveUp = () => {};
    const busy = (hooks: RendererHooks): Renderer => ({
      ...renderer,
      start: vi.fn(async () => {
        hooks.onLockWait();
        await new Promise<void>((resolve) => {
          giveUp = resolve;
        });
        throw new HostBusyError(busyError);
      }),
    });
    const previews = new Previews((_platform, hooks) => busy(hooks), path.join(await tempDir(), "previews"));
    const changed = vi.fn();
    previews.onChange(changed);
    const drawing = previews.render(await jobFor("ios"));
    await vi.waitFor(() => expect(previews.isBlocked("ios")).toBe(true));
    expect(changed).toHaveBeenCalled();
    giveUp();
    expect(await drawing).toEqual({ ok: false, error: busyError });
    expect(previews.isBlocked("ios")).toBe(false);
  });
});
