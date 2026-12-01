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

  it("keeps Fixed and the variant the page shows for each screen apart", async () => {
    const facts = fakeFacts();
    const [paywall] = facts.screens();
    const other = { ...paywall!, id: "react-native:src/Other.tsx#Other", name: "Other" };
    const { post, snapshots, page } = await servedWorkspace({ ...facts, screens: () => [paywall!, other] });
    const stream = await snapshots();
    const free = { concept: false, layout: false, look: false, text: false, journey: false };
    for (const aspect of ["look", "text", "journey"]) await post("/api/fixed", { aspect, fixed: false });
    const tab = await page("tab");
    await tab.view("original");
    await post("/api/open", { screen: other.id });
    const opened = await stream.until((snapshot) => snapshot.screen === other.id);
    expect(opened.fixed).toEqual({ concept: false, layout: false, look: true, text: true, journey: true });
    await post("/api/open", { screen: SCREEN_ID });
    expect((await stream.until((snapshot) => snapshot.screen === SCREEN_ID)).fixed).toEqual(free);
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

  it("asks from outside the page grow from the variant the page shows, once it can grow", async () => {
    const { post, snapshots, runs, page } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const tab = await page("tab");
    await tab.view("run1/1");
    expect((await stream.until((snapshot) => snapshot.error === null)).viewing).toBe("original");
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    await stream.until((snapshot) => snapshot.viewing === "run1/1");
    expect((await tab.view("elsewhere")).status).toBe(409);
    expect((await post("/api/view", { page: "unknown", screen: SCREEN_ID, variant: "run1/1" })).status).toBe(
      409,
    );
  });

  it("ignores a page's report about a screen that isn't open", async () => {
    const { post, snapshots, runs, page } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    const tab = await page("tab");
    expect((await tab.view("run1/1", "react-native:src/Gone.tsx#Gone")).status).toBe(202);
    await post("/api/fixed", { aspect: "layout", fixed: true });
    expect((await stream.until((snapshot) => snapshot.fixed.layout)).viewing).toBe("original");
  });

  it("follows the page that reported last, and the others once it closes", async () => {
    const { post, snapshots, runs, page } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n" });
    await runs[0]!.accept(2, { [SCREEN_FILE]: "export default function PaywallScreen() { return 2; }\n" });
    const [first, second] = [await page("first"), await page("second")];
    await first.view("run1/1");
    await second.view("run1/2");
    await stream.until((snapshot) => snapshot.viewing === "run1/2");
    await second.close();
    await stream.until((snapshot) => snapshot.viewing === "run1/1");
    await first.close();
    expect((await stream.until((snapshot) => snapshot.viewing === "original")).tree.current).toBe("original");
  });

  it("saves nothing when a page leaves, even once the workspace has closed", async () => {
    const { workspace } = await openWorkspace(await appRepo(), await tempDir());
    const leave = workspace.pageOpened("tab");
    await workspace.close();
    const save = vi.spyOn(Store.prototype, "save");
    leave();
    expect(save).not.toHaveBeenCalled();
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
    expect((await new Store(dir).load()).screens.s?.fixed).toEqual({ ...fixed, layout: false });
  });

  it("loads and shows a round saved when an explore could make 1", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const first = await openWorkspace(app, workDir);
    await first.workspace.ask(explore(1) as Parameters<typeof first.workspace.ask>[0]);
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
    };
    const selection = { kind: "screen", screen: SCREEN_ID };
    const saved = { ...ask, selection, keep: old, variants: [], seconds: 1 };
    const tree = { current: "root", variants: [variant] };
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

  it("grows new rounds and versions from an older variant it continues from, keeping later rounds, after a reopen too", async () => {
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
    // Round 2 grows from Round 1's first, and the base moves deeper, to Round 2's.
    await workspace.pick("run1/1");
    await workspace.ask({ ...explore(2), from: "run1/1" } as Body);
    await runs[1]!.accept(1, screenCode(3));
    runs[1]!.finish();
    await allDone();
    await workspace.pick("run2/1");

    // Back to Round 1's second, from the stopped round.
    await workspace.pick("run1/2");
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
    expect(reopened.asks).toHaveLength(4);
  });
});
