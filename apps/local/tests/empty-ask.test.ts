import { describe, expect, it } from "vitest";
import { tempDir, writeFiles } from "../../../packages/runner/tests/helpers/repo.js";
import { snapshotSchema } from "../src/api.js";
import { Store } from "../src/server/store.js";
import { explore, KEEP_TEXT, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

const CODE = { [SCREEN_FILE]: "export default function PaywallScreen() { return 5; }\n" };
const STOPPED = "Stopped before any design was ready.";
const CUT_OFF = "Your agent stopped before any design was ready.";
const LINK = { kind: "link", url: "https://example.com" } as const;

/** A workspace whose ask for `count` just started, as run1. */
async function asked(count = 2) {
  const served = await servedWorkspace();
  const stream = await served.snapshots();
  await served.post("/api/ask", { ...explore(count), references: [LINK] });
  await stream.until((snapshot) => snapshot.asks.length === 1);
  return { ...served, run: served.runs[0]!, stream };
}

/** The same once it was stopped with nothing made. */
async function stoppedEmpty() {
  const served = await asked();
  await served.post("/api/stop", { ask: "run1" });
  await served.stream.until((snapshot) => snapshot.emptyAsk !== null);
  return served;
}

describe("an ask that ends with nothing", () => {
  it("is no round once stopped, and is kept whole with why, as its screen's empty ask", async () => {
    const { post, stream } = await asked();
    await post("/api/stop", { ask: "run1" });
    const { asks, emptyAsk, tree } = await stream.until((snapshot) => snapshot.emptyAsk !== null);
    expect(asks).toEqual([]);
    expect(tree.variants.map(({ id }) => id)).toEqual(["original"]);
    expect(emptyAsk?.why).toBe(STOPPED);
    const { text, from, selection, keep, mode, count } = explore(2);
    expect(emptyAsk?.ask).toMatchObject({ id: "run1", text, from, selection, keep, mode, count });
    expect(emptyAsk?.ask.references).toEqual([LINK]);
  });

  it.each([
    ["its agent stopped", "fail", CUT_OFF],
    [
      "nothing fit what was locked",
      "reject",
      "Nothing fit what was locked. Unlock something, then send it from the ask box.",
    ],
  ] as const)("says why when %s", async (_, how, why) => {
    const { run, stream } = await asked();
    for (const index of [1, 2] as const) {
      if (how === "fail") run.fail(index, "Coding agent stopped before finishing this variant.");
      else run.reject(index, ["Too close."], 0);
    }
    run.finish();
    const { asks, emptyAsk } = await stream.until((snapshot) => snapshot.emptyAsk !== null);
    expect(asks).toEqual([]);
    expect(emptyAsk?.why).toBe(why);
  });

  it("has the agent's reply to an ask it couldn't design from, after a restart too", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { workspace, runs } = await openWorkspace(app, workDir);
    const replied = snapshotWhere(workspace, (snapshot) => snapshot.emptyAsk !== null);
    await workspace.ask(explore(2) as Parameters<typeof workspace.ask>[0]);
    const run = runs[0]!;
    run.reply = "What would you like to change on Paywall?";
    for (const index of [1, 2] as const) run.fail(index, "Coding agent was stopped.");
    run.finish();
    const shown = { asks: [], emptyAsk: { why: run.reply, isReply: true, ask: { id: "run1" } } };
    expect(snapshotSchema.parse(await replied)).toMatchObject(shown);
    await workspace.close();
    const reopened = (await openWorkspace(app, workDir)).workspace;
    expect(snapshotSchema.parse(reopened.snapshot())).toMatchObject(shown);
  });

  it("says it was stopped when the agent was replying as the user stopped it", async () => {
    const { post, run, stream } = await asked();
    run.reply = "What would you like to change on Paywall?";
    await post("/api/stop", { ask: "run1" });
    const { emptyAsk } = await stream.until((snapshot) => snapshot.emptyAsk !== null);
    expect(emptyAsk?.why).toBe(STOPPED);
    expect(emptyAsk).not.toHaveProperty("isReply");
  });

  it("is shown running until its agent has stopped, with the next ask waiting behind it", async () => {
    const { workspace, runs } = await openWorkspace(await appRepo(), await tempDir());
    type Body = Parameters<typeof workspace.ask>[0];
    await workspace.ask(explore(2) as Body);
    let closed = () => {};
    runs[0]!.close = () =>
      new Promise<void>((resolve) => {
        closed = resolve;
      });
    const stopping = workspace.stop("run1");
    runs[0]!.finish();
    await expect(workspace.ask(explore(2) as Body)).resolves.toMatchObject({ variants: [] });
    expect(workspace.snapshot()).toMatchObject({ asks: [{ id: "run1", seconds: null }], emptyAsk: null });
    expect(runs).toHaveLength(1);
    await expect(workspace.stop("run1")).rejects.toThrow("That ask isn't running any more.");
    const next = snapshotWhere(workspace, ({ asks }) => asks[0]?.variants[0] === "run2/1");
    closed();
    await stopping;
    expect(await next).toMatchObject({ asks: [{ seconds: null }], emptyAsk: { ask: { id: "run1" } } });
    expect(runs).toHaveLength(2);
  });

  it("ends once, as stopped, when its agent finishes while Stop waits", async () => {
    const { workspace, runs } = await openWorkspace(await appRepo(), await tempDir());
    await workspace.ask(explore(2) as Parameters<typeof workspace.ask>[0]);
    await runs[0]!.accept(1, CODE);
    let closed = () => {};
    runs[0]!.close = () =>
      new Promise<void>((resolve) => {
        closed = resolve;
      });
    const stopping = workspace.stop("run1");
    runs[0]!.finish();
    await runs[0]!.done;
    closed();
    await stopping;
    const { asks, tree, emptyAsk } = workspace.snapshot();
    expect(asks).toMatchObject([{ id: "run1", ended: "stopped", variants: ["run1/1"] }]);
    expect(tree.variants.filter(({ id }) => id === "run1/1")).toHaveLength(1);
    expect(emptyAsk).toBeNull();
  });

  it("stays a round when stopped after one design was ready", async () => {
    const { run, post, stream } = await asked();
    await run.accept(1, CODE);
    await post("/api/stop", { ask: "run1" });
    const { asks, emptyAsk } = await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);
    expect(asks[0]).toMatchObject({ ended: "stopped", variants: ["run1/1"] });
    expect(emptyAsk).toBeNull();
  });
});

describe("the empty ask", () => {
  it("goes once another ask starts, and stays when one is refused", async () => {
    const { post, stream, workspace } = await stoppedEmpty();
    expect((await post("/api/ask", { ...explore(2), from: "nowhere" })).status).toBe(409);
    expect(workspace.snapshot().emptyAsk?.ask.id).toBe("run1");
    await post("/api/ask", explore(2));
    const next = await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(next).toMatchObject({ asks: [{ id: "run2" }], emptyAsk: null });
  });

  it("goes when dismissed, and only it", async () => {
    const { post, workspace } = await stoppedEmpty();
    expect((await post("/api/ask/dismiss", { ask: "run9" })).status).toBe(202);
    expect(workspace.snapshot().emptyAsk).not.toBeNull();
    await post("/api/ask/dismiss", { ask: "run1" });
    expect(workspace.snapshot().emptyAsk).toBeNull();
  });

  it("is kept over a restart, and one cut off by Codual stopping is one", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { workspace } = await openWorkspace(app, workDir);
    const started = snapshotWhere(workspace, (snapshot) => snapshot.asks.length === 1);
    await workspace.ask(explore(2) as Parameters<typeof workspace.ask>[0]);
    await started;
    await workspace.close();
    const first = (await openWorkspace(app, workDir)).workspace;
    expect(first.snapshot()).toMatchObject({ asks: [], emptyAsk: { ask: { id: "run1" }, why: CUT_OFF } });
    const changed = snapshotWhere(first, (snapshot) => !snapshot.fixed.look);
    await first.fix("look", false);
    await changed;
    await first.close();
    const second = (await openWorkspace(app, workDir)).workspace;
    expect(second.snapshot().emptyAsk?.ask.id).toBe("run1");
  });

  it("is none of the empty rounds saved before, which are dropped", async () => {
    const dir = await tempDir();
    const variant = (id: string, state: string) => ({
      id,
      parent: id === "root" ? null : "root",
      branch: `variants/${id}`,
      platforms: ["ios"],
      status: state === "failed" ? { state, reason: "Why." } : { state },
    });
    const ask = (id: string, seconds: number | null) => ({
      id,
      text: id,
      mode: "explore",
      quickAsk: null,
      from: "root",
      selection: { kind: "screen", screen: SCREEN_ID },
      keep: KEEP_TEXT,
      variants: [`${id}/1`],
      count: 1,
      seconds,
    });
    const tree = {
      current: "root",
      variants: [variant("root", "built"), variant("a/1", "accepted"), variant("b/1", "failed")],
    };
    const load = async (asks: readonly unknown[]) => {
      const screen = { rootCommit: "abc", tree, asks, views: {}, saved: {} };
      await writeFiles(dir, {
        "workspace.json": JSON.stringify({ version: 1, screen: null, screens: { s: screen } }),
      });
      return (await new Store(dir).load()).screens.s!;
    };
    const old = await load([ask("b", 9), ask("a", 9)]);
    expect(old.asks.map(({ id }) => id)).toEqual(["a"]);
    expect(old.emptyAsks).toEqual([]);
    const cutOff = await load([ask("b", 9), ask("a", 9), ask("c", null)]);
    expect(cutOff.emptyAsks.map(({ id }) => id)).toEqual(["c"]);
    const beforeItsRun = await load([ask("a", 9), { ...ask("d", null), variants: [] }]);
    expect(beforeItsRun.emptyAsks).toMatchObject([
      { id: "d", ended: "interrupted", unstarted: "Codual stopped before this ask started." },
    ]);
  });
});
