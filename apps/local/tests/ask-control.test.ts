import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { askRequestSchema } from "../src/api.js";
import { UNDO_WINDOW_MS } from "../src/server/workspace.js";
import { explore, SCREEN_FILE } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

const VARIANT_TEXT = "export default function PaywallScreen() { return 'warm'; }\n";
const BRANCH = "design/direction-1";

describe("running one ask at a time", () => {
  it("queues a second ask sent while the first is still starting, rather than start it beside it", async () => {
    const { post, runs, workspace } = await servedWorkspace();
    const answers = await Promise.all([post("/api/ask", explore(2)), post("/api/ask", explore(2))]);
    expect(answers.map(({ status }) => status)).toEqual([202, 202]);
    expect(runs).toHaveLength(1);
    expect(workspace.snapshot().queue.asks).toHaveLength(1);
  });

  it("stops an ask: the ready variants stay, the rest are left out, and later events change nothing", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(3));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: VARIANT_TEXT });
    await stream.until((snapshot) => snapshot.tree.variants[1]?.status.state === "accepted");
    expect((await post("/api/stop", { ask: "run1" })).status).toBe(202);
    const stopped = await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);
    expect(stopped.asks[0]).toMatchObject({ ended: "stopped", variants: ["run1/1"] });
    expect(stopped.tree.variants.map((variant) => variant.id)).toEqual(["original", "run1/1"]);
    expect(runs[0]!.closed).toBe(true);
    await runs[0]!.accept(2, { [SCREEN_FILE]: VARIANT_TEXT });
    runs[0]!.finish();
    await post("/api/fixed", { aspect: "look", fixed: false });
    const later = await stream.until((snapshot) => !snapshot.fixed.look);
    expect(later.tree.variants.map((variant) => variant.id)).toEqual(["original", "run1/1"]);
  });

  it("refuses to stop an ask that isn't running", async () => {
    const { post } = await servedWorkspace();
    const refused = await post("/api/stop", { ask: "nowhere" });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toBe("That ask isn't running any more.");
  });
});

describe("quick asks", () => {
  it("keep their preset for that ask alone, leaving Fixed as it was", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    const before = (await stream.until(() => true)).fixed;
    const preset = { concept: true, layout: false, look: false, text: true, journey: true };
    await post("/api/ask", { ...explore(2), text: "More like this", quickAsk: "new-designs", keep: preset });
    const asked = await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(asked.fixed).toEqual(before);
    expect(asked.asks[0]?.keep).toEqual(preset);
    expect(runs[0]?.request.keep).toEqual(preset);
  });
});

describe("starter asks", () => {
  it("keep their locks for that ask alone, leaving Fixed as it was", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    const before = (await stream.until(() => true)).fixed;
    const keep = { concept: false, layout: true, look: false, text: true, journey: true };
    await post("/api/ask", { ...explore(2), keep, keepOnce: true });
    const asked = await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(asked.fixed).toEqual(before);
    expect(runs[0]?.request.keep).toEqual(keep);
  });
});

describe("undoing Save as branch", () => {
  async function saved() {
    const served = await servedWorkspace();
    const stream = await served.snapshots();
    await served.post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await served.runs[0]!.accept(1, { [SCREEN_FILE]: VARIANT_TEXT, "src/Added.tsx": "export {};\n" });
    await stream.until((snapshot) => snapshot.tree.variants[1]?.status.state === "accepted");
    await served.post("/api/use", { variant: "run1/1" });
    const snapshot = await stream.until((each) => "run1/1" in each.saved);
    return { ...served, stream, snapshot };
  }

  it("deletes the variant's branch, and forgets it was saved", async () => {
    const { post, stream, snapshot, app } = await saved();
    expect(snapshot).toMatchObject({ saved: { "run1/1": BRANCH }, undoableSave: "run1/1" });
    expect((await post("/api/use/undo", { variant: "run1/1" })).status).toBe(202);
    await stream.until((each) => !("run1/1" in each.saved));
    expect(gitIn(app.repo, "branch", "--list", "design/*")).toBe("");
    expect(gitIn(app.repo, "status", "--porcelain")).toBe("");
    expect((await post("/api/use/undo", { variant: "run1/1" })).status).toBe(409);
  });

  it("won't undo once you're on that branch", async () => {
    const { post, workspace, app } = await saved();
    gitIn(app.repo, "checkout", "--quiet", BRANCH);
    const refused = await post("/api/use/undo", { variant: "run1/1" });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain(`${BRANCH} is checked out, so it was kept`);
    // Said in the answer alone, for the toast that asked: never as the workspace's error too.
    expect(workspace.snapshot()).toMatchObject({ error: null, saved: { "run1/1": BRANCH } });
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(VARIANT_TEXT);
  });

  it("says when Undo's time is up, without waiting for anything else to change", async () => {
    const app = await appRepo();
    const { workspace, runs } = await openWorkspace(app, await tempDir(), undefined, undefined, {
      undoWindowMs: 50,
    });
    await workspace.ask(askRequestSchema.parse(explore(2)));
    await runs[0]!.accept(1, { [SCREEN_FILE]: VARIANT_TEXT });
    await workspace.use("run1/1");
    expect(workspace.snapshot().undoableSave).toBe("run1/1");
    const expired = await snapshotWhere(workspace, (snapshot) => snapshot.undoableSave === null);
    expect(expired.saved).toEqual({ "run1/1": BRANCH });
  });

  it("won't undo once the time for it has passed", async () => {
    const { post, app } = await saved();
    const later = Date.now() + UNDO_WINDOW_MS + 1;
    vi.spyOn(Date, "now").mockReturnValue(later);
    const refused = await post("/api/use/undo", { variant: "run1/1" });
    vi.restoreAllMocks();
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("only right after saving");
    expect(gitIn(app.repo, "branch", "--list", "design/*", "--format=%(refname:short)")).toBe(BRANCH);
  });
});
