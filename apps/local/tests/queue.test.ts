import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { type AskRequestBody, startedAskSchema } from "../src/api.js";
import type { StartRun } from "../src/server/ask-run.js";
import {
  NOT_FIRST,
  NOT_QUEUED,
  PICTURES_GONE,
  QUEUE_FULL,
  QUEUE_NOT_SAVED,
  START_GONE,
  STARTING,
} from "../src/server/asking.js";
import { Store } from "../src/server/store.js";
import type { Workspace } from "../src/server/workspace.js";
import { explore, fakeFacts, fakeRuns, KEEP_TEXT, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

const PNG = Buffer.from("\x89PNG\r\n\x1a\npicture", "latin1").toString("base64");
const IMAGE = { kind: "image", data: PNG } as const;
const LINK = { kind: "link", url: "https://example.com" } as const;
const PART = { kind: "part", screen: SCREEN_ID, part: "stack-v/lazy-list" } as const;
const KEEP_LOOK = { concept: false, layout: false, look: true, text: false, journey: false };
const CODE = { [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n" };

/** An Explore from your current screen with these words, and anything else it's sent with. */
const asking = (text: string, more: object = {}) => ({ ...explore(2), text, ...more }) as AskRequestBody;

/** The snapshot once the run `id` has started, set up before what starts it. */
const runStarted = (workspace: Workspace, id: string) =>
  snapshotWhere(workspace, ({ asks }) => asks.some(({ variants }) => variants[0] === `${id}/1`));

/** A workspace with one round, run1, whose first variant is ready, and an ask, run2, running. */
async function roundThenRunning() {
  const app = await appRepo();
  const workDir = await tempDir();
  const opened = await openWorkspace(app, workDir);
  const { workspace, runs } = opened;
  await workspace.ask(asking("First"));
  await runs[0]!.accept(1, CODE);
  const over = snapshotWhere(workspace, ({ asks }) => asks[0]?.seconds !== null);
  runs[0]!.finish();
  await over;
  await workspace.ask(asking("Running"));
  return { ...opened, app, workDir };
}

/**
 * Holds every save that has the ask `id` as started until the test lets them save or fail; `reached` settles once one
 * comes. The others save as usual.
 */
function holdStartedSaves(id: string) {
  const save = Store.prototype.save;
  let reach = () => {};
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  let settle = (_error?: Error) => {};
  const held = new Promise<void>((resolve, reject) => {
    settle = (error) => (error === undefined ? resolve() : reject(error));
  });
  held.catch(() => undefined);
  vi.spyOn(Store.prototype, "save").mockImplementation(async function (this: Store, state) {
    if (state.screens[SCREEN_ID]?.asks.some((ask) => ask.id === id) !== true) return save.call(this, state);
    reach();
    await held;
    return save.call(this, state);
  });
  return { reached, letSave: () => settle(), failSave: () => settle(new Error("ENOSPC")) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the queue", () => {
  it("hands a run what the page called the screen, and nothing when it didn't say", async () => {
    const { workspace, runs } = await openWorkspace(await appRepo(), await tempDir());
    await workspace.ask(asking("A", { screenName: "Plans" }));
    await workspace.ask(asking("B"));
    expect(workspace.snapshot().asks[0]).toMatchObject({ text: "A" });
    expect(workspace.snapshot().asks[0]).not.toHaveProperty("screenName");
    const second = runStarted(workspace, "run2");
    await workspace.stop("run1");
    await second;
    expect(runs.map(({ request }) => request.screenName)).toEqual(["Plans", undefined]);
    const { emptyAsk } = workspace.snapshot();
    expect(emptyAsk?.ask).toMatchObject({ text: "A" });
    expect(emptyAsk?.ask).not.toHaveProperty("screenName");
  });

  it("starts each ask in turn as the one before ends, however it ended, keeping its id and place", async () => {
    const { workspace, runs } = await openWorkspace(await appRepo(), await tempDir());
    await workspace.ask(asking("A"));
    const queued = [];
    for (const text of ["B", "C", "D"]) queued.push((await workspace.ask(asking(text, { count: 3 }))).id);
    expect(runs).toHaveLength(1);
    expect(workspace.snapshot().queue).toMatchObject({ asks: [{ text: "B" }, { text: "C" }, { text: "D" }] });
    const second = runStarted(workspace, "run2");
    await workspace.stop("run1");
    await second;
    const third = runStarted(workspace, "run3");
    for (const number of [1, 2, 3] as const) runs[1]!.fail(number, "Coding agent stopped.");
    runs[1]!.finish();
    await third;
    const fourth = runStarted(workspace, "run4");
    await runs[2]!.accept(1, CODE);
    runs[2]!.finish();
    await fourth;
    expect(runs.map(({ request }) => [request.ask, request.count])).toEqual([
      ["A", 2],
      ["B", 3],
      ["C", 3],
      ["D", 3],
    ]);
    expect(workspace.snapshot().asks.map(({ id }) => id)).toEqual(queued.slice(1));
    expect(workspace.snapshot().queue.asks).toEqual([]);
  });

  it("runs exactly what was shown when it was sent, whatever changes before its turn", async () => {
    const { workspace, runs, app } = await roundThenRunning();
    const sent = {
      text: "Calmer",
      quickAsk: null,
      from: "run1/1",
      selection: PART,
      screenName: "Paywall",
      keep: KEEP_LOOK,
      keepOnce: true,
      mode: "refine",
      references: [IMAGE, LINK],
    } as AskRequestBody;
    const fixed = workspace.snapshot().fixed;
    await workspace.ask(sent);
    expect(workspace.snapshot().fixed).toEqual(fixed);
    await workspace.ask(asking("Typed", { keep: { ...KEEP_TEXT, look: true } }));
    expect(workspace.snapshot().fixed).toEqual({ ...KEEP_TEXT, look: true });
    await workspace.fix("look", false);
    const third = runStarted(workspace, "run3");
    runs[1]!.finish();
    await third;
    expect(runs[2]!.request).toMatchObject({
      baseCommit: gitIn(app.repo, "rev-parse", "variants/run1/1"),
      ask: "Calmer",
      selection: PART,
      screenName: "Paywall",
      keep: KEEP_LOOK,
      mode: "refine",
      count: 1,
      references: [IMAGE, LINK],
    });
    expect(runs[2]!.options.parent).toBe("run1/1");
    expect(runs).toHaveLength(3);
  });

  it("doesn't run from another design when its own is gone: its words come back, with why, and the next starts", async () => {
    const { workspace, runs, app } = await roundThenRunning();
    await workspace.ask({ ...asking("From the round"), from: "run1/1" });
    await workspace.ask(asking("From your screen"));
    gitIn(app.repo, "branch", "-D", "variants/run1/1");
    const third = runStarted(workspace, "run3");
    await runs[1]!.accept(1, CODE);
    runs[1]!.finish();
    const { emptyAsk } = await third;
    expect(emptyAsk).toMatchObject({ ask: { text: "From the round", from: "run1/1" }, why: START_GONE });
    expect(runs.map(({ request }) => request.ask)).toEqual(["First", "Running", "From your screen"]);
  });

  it("doesn't run without its pictures, and asks ending so one after another each keep their words", async () => {
    const { workspace, runs, workDir } = await roundThenRunning();
    for (const text of ["One", "Two"]) await workspace.ask(asking(text, { references: [IMAGE] }));
    await rm(path.join(workDir, "references"), { recursive: true });
    const both = snapshotWhere(workspace, ({ emptyAsk }) => emptyAsk?.ask.text === "Two");
    await runs[1]!.accept(1, CODE);
    runs[1]!.finish();
    expect((await both).emptyAsk).toMatchObject({ ask: { text: "Two" }, why: PICTURES_GONE });
    workspace.dismissEmptyAsk(workspace.snapshot().emptyAsk!.ask.id);
    expect(workspace.snapshot().emptyAsk).toMatchObject({ ask: { text: "One" }, why: PICTURES_GONE });
    expect(runs).toHaveLength(2);
  });

  it("holds at most five waiting asks, and says so", async () => {
    const { workspace } = await openWorkspace(await appRepo(), await tempDir());
    await workspace.ask(asking("Running"));
    for (const text of ["1", "2", "3", "4", "5"]) await workspace.ask(asking(text));
    await expect(workspace.ask(asking("6"))).rejects.toThrow(QUEUE_FULL);
    expect(workspace.snapshot().queue.asks).toHaveLength(5);
  });

  it("takes an ask out with Remove, and can't take out one that has started", async () => {
    const { post, workspace, runs } = await servedWorkspace();
    await post("/api/ask", asking("Running"));
    const [first, second] = await Promise.all(
      ["Removed", "Kept"].map(
        async (text) => startedAskSchema.parse(await (await post("/api/ask", asking(text))).json()).id,
      ),
    );
    expect((await post("/api/queue/remove", { ask: first })).status).toBe(202);
    expect(await (await post("/api/queue/remove", { ask: first })).text()).toBe(NOT_QUEUED);
    const next = runStarted(workspace, "run2");
    runs[0]!.finish();
    await next;
    expect(await (await post("/api/queue/remove", { ask: second })).text()).toBe(NOT_QUEUED);
    expect(runs.map(({ request }) => request.ask)).toEqual(["Running", "Kept"]);
  });

  it("saves an ask as started before its run starts, so nothing runs it again", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { runs, startRun } = fakeRuns(app.repo);
    const saved: { asks: { id: string }[]; queue: unknown[] }[] = [];
    const recording: StartRun = async (request, options) => {
      if (runs.length > 0)
        saved.push(
          JSON.parse(await readFile(path.join(workDir, "workspace.json"), "utf8")).screens[SCREEN_ID],
        );
      return startRun(request, options);
    };
    const { workspace } = await openWorkspace(app, workDir, fakeFacts(), recording);
    await workspace.ask(asking("Running"));
    const { id } = await workspace.ask(asking("Next"));
    const saves = holdStartedSaves(id);
    const next = runStarted(workspace, "run2");
    runs[0]!.finish();
    await saves.reached;
    expect(runs).toHaveLength(1);
    saves.letSave();
    await next;
    expect(saved[0]?.asks.map((ask) => ask.id)).toContain(id);
    expect(saved[0]?.queue).toEqual([]);
  });

  it("waits for Start after a restart, starts once however often it's pressed, then goes on by itself", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const before = await openWorkspace(app, workDir);
    await before.workspace.ask(asking("Cut off"));
    const [first, second] = [
      await before.workspace.ask(asking("B")),
      await before.workspace.ask(asking("C")),
    ].map(({ id }) => id);
    await before.workspace.close();
    const { runs, startRun } = fakeRuns(app.repo, "later");
    const { workspace } = await openWorkspace(app, workDir, fakeFacts(), startRun);
    expect(workspace.snapshot()).toMatchObject({
      queue: { asks: [{ id: first }, { id: second }], isHeld: true },
      emptyAsk: { ask: { text: "Cut off" } },
    });
    await workspace.ask(asking("D"));
    expect(workspace.snapshot().queue.asks.map(({ text }) => text)).toEqual(["B", "C", "D"]);
    await expect(workspace.startQueue(second!)).rejects.toThrow(NOT_FIRST);
    expect(runs).toHaveLength(0);
    const started = runStarted(workspace, "later1");
    await Promise.all([workspace.startQueue(first!), workspace.startQueue(first!)]);
    await started;
    expect(workspace.snapshot().queue.isHeld).toBe(false);
    const next = runStarted(workspace, "later2");
    runs[0]!.finish();
    await next;
    expect(runs.map(({ request }) => request.ask)).toEqual(["B", "C"]);
  });

  it("waits for Start when a start can't be saved, without running it, its place and a refused Remove kept", async () => {
    const { workspace, runs } = await openWorkspace(await appRepo(), await tempDir());
    await workspace.ask(asking("Running"));
    const { id } = await workspace.ask(asking("Next"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const saves = holdStartedSaves(id);
    runs[0]!.finish();
    await saves.reached;
    await expect(workspace.unqueue(id)).rejects.toThrow(STARTING);
    for (const text of ["2", "3", "4", "5"]) await workspace.ask(asking(text));
    await expect(workspace.ask(asking("6"))).rejects.toThrow(QUEUE_FULL);
    const refused = snapshotWhere(workspace, ({ error }) => error === QUEUE_NOT_SAVED);
    saves.failSave();
    const { queue } = await refused;
    expect(queue.isHeld).toBe(true);
    expect(queue.asks.map((ask) => ask.text)).toEqual(["Next", "2", "3", "4", "5"]);
    expect(runs).toHaveLength(1);
    vi.mocked(Store.prototype.save).mockRestore();
    const started = runStarted(workspace, "run2");
    await workspace.startQueue(id);
    await started;
    expect(runs.map(({ request }) => request.ask)).toEqual(["Running", "Next"]);
  });

  it("starts nothing more once Codual is stopping, and keeps what waits", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { workspace, runs, findInspiration } = await openWorkspace(app, workDir);
    await workspace.ask(asking("Running"));
    await workspace.ask(asking("Next"));
    let endSearch = () => {};
    findInspiration.mockImplementation(
      () =>
        new Promise((resolve) => {
          endSearch = () => resolve([]);
        }),
    );
    void workspace.find("tables", new AbortController().signal).catch(() => undefined);
    const saves = vi.spyOn(Store.prototype, "save");
    const closing = workspace.close();
    const over = snapshotWhere(workspace, ({ asks }) => asks.length === 0);
    runs[0]!.finish();
    await over;
    const startsSaved = saves.mock.calls.filter(([state]) => state.screens[SCREEN_ID]?.asks.length !== 0);
    expect(startsSaved).toEqual([]);
    endSearch();
    await closing;
    expect(runs).toHaveLength(1);
    expect((await new Store(workDir).load()).screens[SCREEN_ID]?.queue.map(({ text }) => text)).toEqual([
      "Next",
    ]);
  });
});
