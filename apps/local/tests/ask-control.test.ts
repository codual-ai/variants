import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { CHANGED_SINCE } from "../src/server/apply-variant.js";
import { ONE_ASK_AT_A_TIME } from "../src/server/asking.js";
import { explore, SCREEN_FILE, SCREEN_TEXT } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace } from "./helpers/served.js";

const VARIANT_TEXT = "export default function PaywallScreen() { return 'warm'; }\n";

describe("running one ask at a time", () => {
  it("refuses a second ask on the screen while one runs, then takes one once it's done", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    expect((await post("/api/ask", explore(2))).status).toBe(202);
    const refused = await post("/api/ask", explore(2));
    expect(refused.status).toBe(409);
    expect(await refused.text()).toBe(ONE_ASK_AT_A_TIME);
    expect((await stream.until((snapshot) => snapshot.error !== null)).error).toBe(ONE_ASK_AT_A_TIME);
    expect(runs).toHaveLength(1);
    runs[0]!.finish();
    await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);
    expect((await post("/api/ask", explore(2))).status).toBe(202);
  });

  it("refuses a second ask sent while the first is still starting", async () => {
    const { post, runs } = await servedWorkspace();
    const [first, second] = await Promise.all([post("/api/ask", explore(2)), post("/api/ask", explore(2))]);
    expect([first.status, second.status].sort()).toEqual([202, 409]);
    expect(runs).toHaveLength(1);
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

  it("takes no new ask while a stopped one's agent is still stopping", async () => {
    const { workspace, runs } = await openWorkspace(await appRepo(), await tempDir());
    type Body = Parameters<typeof workspace.ask>[0];
    await workspace.ask(explore(2) as Body);
    let closed = () => {};
    runs[0]!.close = () =>
      new Promise<void>((resolve) => {
        closed = resolve;
      });
    const stopping = workspace.stop("run1");
    await expect(workspace.ask(explore(2) as Body)).rejects.toThrow(ONE_ASK_AT_A_TIME);
    closed();
    await stopping;
    await expect(workspace.ask(explore(2) as Body)).resolves.toMatchObject({ id: "run2" });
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

describe("undoing Use this one", () => {
  async function used() {
    const served = await servedWorkspace();
    const stream = await served.snapshots();
    await served.post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await served.runs[0]!.accept(1, { [SCREEN_FILE]: VARIANT_TEXT, "src/Added.tsx": "export {};\n" });
    await stream.until((snapshot) => snapshot.tree.variants[1]?.status.state === "accepted");
    await served.post("/api/use", { variant: "run1/1" });
    const snapshot = await stream.until((each) => each.used !== null);
    return { ...served, stream, snapshot };
  }

  it("puts the files back as they are in your branch, and forgets the variant was used", async () => {
    const { post, stream, snapshot, app } = await used();
    expect(snapshot.used).toMatchObject({ variant: "run1/1", files: 2, canUndo: true });
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(VARIANT_TEXT);
    expect((await post("/api/use/undo", { variant: "run1/1" })).status).toBe(202);
    await stream.until((each) => each.used === null);
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(SCREEN_TEXT);
    expect(gitIn(app.repo, "status", "--porcelain")).toBe("");
  });

  it("won't undo once one of those files changed since", async () => {
    const { post, stream, app } = await used();
    await writeFile(path.join(app.repo, SCREEN_FILE), "edited in the editor\n");
    const refused = await post("/api/use/undo", { variant: "run1/1" });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toBe(CHANGED_SINCE);
    expect((await stream.until((each) => each.error !== null)).used?.variant).toBe("run1/1");
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe("edited in the editor\n");
  });
});
