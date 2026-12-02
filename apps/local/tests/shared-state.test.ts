import { afterEach, describe, expect, it, vi } from "vitest";
import { gitIn, tempDir, writeFiles } from "../../../packages/runner/tests/helpers/repo.js";
import { snapshotSchema } from "../src/api.js";
import { Store } from "../src/server/store.js";
import { explore, fakeFacts, KEEP_TEXT, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

describe("what stays fixed and what the page shows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps Fixed and the phone for each screen apart", async () => {
    const facts = fakeFacts();
    const [paywall] = facts.screens();
    const other = { ...paywall!, id: "react-native:src/Other.tsx#Other", name: "Other" };
    const { post, pick, snapshots, runs, workspace } = await servedWorkspace({
      ...facts,
      screens: () => [paywall!, other],
    });
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    const free = { concept: false, layout: false, look: false, text: false, journey: false };
    for (const aspect of ["look", "text", "journey"]) await post("/api/fixed", { aspect, fixed: false });
    await post("/api/open", { screen: other.id });
    const opened = await stream.until((snapshot) => snapshot.screen === other.id);
    expect(opened.fixed).toEqual({ concept: false, layout: false, look: true, text: true, journey: true });
    // Late: it's the phone of the screen it was put on, not of the one open now.
    expect((await pick("run1/1")).status).toBe(202);
    expect(workspace.snapshot().tree.current).toBe("original");
    await post("/api/open", { screen: SCREEN_ID });
    const back = await stream.until((snapshot) => snapshot.screen === SCREEN_ID);
    expect(back.fixed).toEqual(free);
    expect(back.tree.current).toBe("run1/1");
  });

  it("keeps Fixed per screen, set by the page or by an ask", async () => {
    const { post, snapshots } = await servedWorkspace();
    const stream = await snapshots();
    expect((await stream.until(() => true)).fixed).toEqual({
      concept: false,
      layout: false,
      look: true,
      text: true,
      journey: true,
    });
    const free = { concept: false, layout: false, look: false, text: false, journey: false };
    for (const aspect of ["look", "text", "journey"]) await post("/api/fixed", { aspect, fixed: false });
    expect((await stream.until((snapshot) => !snapshot.fixed.journey)).fixed).toEqual(free);
    await post("/api/ask", explore(2));
    expect((await stream.until((snapshot) => snapshot.asks.length === 1)).fixed).toEqual(KEEP_TEXT);
  });

  it("keeps Fixed as it was when an ask's run can't start", async () => {
    const { post, snapshots } = await servedWorkspace(undefined, async () => {
      throw new Error("The agent isn't installed.");
    });
    const stream = await snapshots();
    const before = (await stream.until(() => true)).fixed;
    const refused = await post("/api/ask", explore(2));
    expect(refused.status).toBe(409);
    expect(await refused.text()).toBe("The agent isn't installed.");
    expect((await stream.until((snapshot) => snapshot.error !== null)).fixed).toEqual(before);
  });

  it("puts a variant on the phone without clearing why another action failed", async () => {
    const { post, pick, snapshots, runs, workspace } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    await post("/api/use", { variant: "nowhere" });
    const { error } = await stream.until((snapshot) => snapshot.error !== null);
    await pick("run1/1");
    expect(workspace.snapshot()).toMatchObject({ error, tree: { current: "run1/1" } });
    expect((await pick("elsewhere")).status).toBe(409);
    expect((await pick("original", "react-native:src/Gone.tsx#Gone")).status).toBe(409);
  });
});

describe("reopening Codual", () => {
  it("shows earlier rounds, leaving out variants that were still drafting when it stopped", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const first = await openWorkspace(app, workDir);
    const asked = snapshotWhere(first.workspace, (snapshot) => snapshot.asks.length === 1);
    first.workspace.ask(explore(2) as Parameters<typeof first.workspace.ask>[0]);
    await asked;
    await first.runs[0]!.accept(1, {
      [SCREEN_FILE]: "export default function PaywallScreen() { return 5; }\n",
    });
    expect(first.workspace.snapshot().details["run1/1"]?.seconds).not.toBeNull();
    await first.workspace.close();

    const reopened = (await openWorkspace(app, workDir)).workspace.snapshot();
    expect(reopened.asks.map((ask) => ask.text)).toEqual(["Make the yearly plan stand out"]);
    expect(reopened.tree.variants.map((variant) => variant.status.state)).toEqual(["built", "accepted"]);
    expect(reopened.asks[0]).toMatchObject({ variants: ["run1/1"], count: 2, ended: "interrupted" });
    expect(reopened.asks[0]?.seconds).not.toBeNull();
    expect(reopened.fixed).toEqual(KEEP_TEXT);
  });

  it("frees the layout of a Fixed saved with no room to explore", async () => {
    const dir = await tempDir();
    const fixed = { concept: false, layout: true, look: true, text: true, journey: true };
    const root = { id: "root", parent: null, branch: "main", platforms: ["ios"], status: { state: "built" } };
    const tree = { current: "root", variants: [root] };
    const screen = { rootCommit: "abc", tree, asks: [], views: {}, used: null, fixed };
    await writeFiles(dir, {
      "workspace.json": JSON.stringify({ version: 1, screen: null, screens: { s: screen } }),
    });
    const state = await new Store(dir).load();
    // Saved before the project kept whether to ask before a pull request: it asks.
    expect(state.asksBeforePullRequest).toBe(true);
    const loaded = state.screens.s;
    expect(loaded?.fixed).toEqual({ ...fixed, layout: false });
    // Saved when one variant written into the working files was kept: dropped, with nothing saved as a branch.
    expect(loaded).toMatchObject({ saved: {} });
    expect(loaded).not.toHaveProperty("used");
  });

  it("loads and shows a round saved when an explore could make 1", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const first = await openWorkspace(app, workDir);
    await first.workspace.ask(explore(1) as Parameters<typeof first.workspace.ask>[0]);
    await first.runs[0]!.accept(1, {
      [SCREEN_FILE]: "export default function PaywallScreen() { return 5; }\n",
    });
    await first.workspace.close();
    const reopened = (await openWorkspace(app, workDir)).workspace.snapshot();
    expect(snapshotSchema.parse(reopened).asks[0]).toMatchObject({ mode: "explore", count: 1 });
  });

  it("reads a Fixed and an ask saved before concepts as leaving the concept free", async () => {
    const dir = await tempDir();
    const old = { layout: true, look: false, text: true, journey: true };
    const variant = {
      id: "root",
      parent: null,
      branch: "main",
      platforms: ["ios"],
      status: { state: "built" },
    };
    const ask = {
      id: "r1",
      text: "Same layout, new looks",
      mode: "explore",
      quickAsk: "new-looks",
      from: "root",
      variants: ["r1/1"],
    };
    const made = { ...variant, id: "r1/1", parent: "root", status: { state: "accepted" } };
    const selection = { kind: "screen", screen: SCREEN_ID };
    const saved = { ...ask, selection, keep: old, seconds: 1 };
    const tree = { current: "root", variants: [variant, made] };
    const screen = { rootCommit: "abc", tree, asks: [saved], views: {}, used: null, fixed: old };
    await writeFiles(dir, {
      "workspace.json": JSON.stringify({ version: 1, screen: null, screens: { s: screen } }),
    });
    const { screens } = await new Store(dir).load();
    expect(screens.s?.fixed).toEqual({ ...old, concept: false });
    expect(screens.s?.asks[0]).toMatchObject({ quickAsk: "new-designs", keep: { ...old, concept: false } });
  });
});

describe("going back to an earlier round", () => {
  const screenCode = (value: number) => ({
    [SCREEN_FILE]: `export default function PaywallScreen() { return ${value}; }\n`,
  });

  it("grows new rounds and versions from an older variant put on the phone, keeping later rounds, after a reopen too", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const { workspace, runs } = await openWorkspace(app, workDir);
    type Body = Parameters<typeof workspace.ask>[0];
    const until = (matches: Parameters<typeof snapshotWhere>[1]) =>
      matches(workspace.snapshot())
        ? Promise.resolve(workspace.snapshot())
        : snapshotWhere(workspace, matches);
    const allDone = () => until((snapshot) => snapshot.asks.every((ask) => ask.seconds !== null));
    const branchOf = (variant: string) => gitIn(app.repo, "rev-parse", `variants/${variant}`);

    // Round 1 ends short: stopped with two of three accepted.
    await workspace.ask(explore(3) as Body);
    await runs[0]!.accept(1, screenCode(1));
    await runs[0]!.accept(2, screenCode(2));
    await workspace.stop("run1");
    await allDone();
    // Round 2 grows from Round 1's first, and the phone moves deeper, to Round 2's.
    workspace.pick(SCREEN_ID, "run1/1");
    await workspace.ask({ ...explore(2), from: "run1/1" } as Body);
    await runs[1]!.accept(1, screenCode(3));
    runs[1]!.finish();
    await allDone();
    workspace.pick(SCREEN_ID, "run2/1");

    // Back to Round 1's second, from the stopped round.
    workspace.pick(SCREEN_ID, "run1/2");
    await workspace.ask({ ...explore(2), from: "run1/2" } as Body);
    expect(runs[2]?.request.baseCommit).toBe(branchOf("run1/2"));
    const explored = workspace.snapshot();
    expect(explored.tree.current).toBe("run1/2");
    expect(explored.asks.map((ask) => ask.from)).toEqual(["original", "run1/1", "run1/2"]);
    expect(explored.tree.variants.find((variant) => variant.id === "run3/1")?.parent).toBe("run1/2");
    expect(explored.tree.variants.find((variant) => variant.id === "run2/1")?.parent).toBe("run1/1");
    await runs[2]!.accept(1, screenCode(4));
    runs[2]!.finish();
    await allDone();

    const { count: _count, ...base } = explore(0);
    await workspace.ask({ ...base, mode: "refine", text: "Warmer", from: "run1/2" } as Body);
    expect(runs[3]?.request.baseCommit).toBe(branchOf("run1/2"));
    expect(workspace.snapshot().tree.variants.find((variant) => variant.id === "run4/1")?.parent).toBe(
      "run1/2",
    );
    await workspace.close();

    const reopened = (await openWorkspace(app, workDir)).workspace.snapshot();
    expect(reopened.tree.current).toBe("run1/2");
    expect(reopened.asks).toHaveLength(3);
  });
});
