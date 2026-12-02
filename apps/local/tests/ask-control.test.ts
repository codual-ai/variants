import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitIn } from "../../../packages/runner/tests/helpers/repo.js";
import { CHANGED_SINCE } from "../src/server/apply-variant.js";
import { explore, SCREEN_FILE, SCREEN_TEXT } from "./helpers/fakes.js";
import { servedWorkspace } from "./helpers/served.js";

const VARIANT_TEXT = "export default function PaywallScreen() { return 'warm'; }\n";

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
