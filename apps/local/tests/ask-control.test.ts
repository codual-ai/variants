import { describe, expect, it } from "vitest";
import { explore, SCREEN_FILE } from "./helpers/fakes.js";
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
