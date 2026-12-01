import { describe, expect, it } from "vitest";
import { explore, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { openWorkspace, servedWorkspace } from "./helpers/served.js";

const rename = (name: string, variant = "run1/1") => ({ screen: SCREEN_ID, variant, name });

/** A served workspace with an ask for two variants still running. */
async function asked() {
  const served = await servedWorkspace();
  const stream = await served.snapshots();
  await served.post("/api/ask", explore(2));
  await stream.until((snapshot) => snapshot.asks.length === 1);
  const nameOf = (id: string) => served.workspace.snapshot().details[id]?.name;
  return { ...served, stream, nameOf, agentName: nameOf("run1/1") };
}

describe("renaming a variant", () => {
  it("shows the given name to every page, while an ask runs, and the agent's for an empty one", async () => {
    const { post, stream, snapshots, nameOf, agentName } = await asked();
    for (const page of [stream, await snapshots()]) {
      expect((await post("/api/rename", rename("  Cozy table "))).status).toBe(202);
      await page.until((snapshot) => snapshot.details["run1/1"]?.name === "Cozy table");
    }
    expect((await post("/api/rename", rename("Cozy table", "run1/2"))).status).toBe(202);
    expect((await post("/api/rename", rename("   "))).status).toBe(202);
    expect(nameOf("run1/1")).toBe(agentName);
    expect(nameOf("run1/2")).toBe("Cozy table");
  });

  it("is kept on disk beside the agent's own label, which the runner's plan rules read", async () => {
    const { post, runs, workDir, app, stream, workspace } = await asked();
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    await stream.until(({ tree }) => tree.variants.some(({ status }) => status.state === "accepted"));
    await post("/api/rename", rename("Cozy table"));
    await workspace.close();
    const { details, tree } = (await openWorkspace(app, workDir)).workspace.snapshot();
    expect(details["run1/1"]?.name).toBe("Cozy table");
    expect(tree.variants.find(({ id }) => id === "run1/1")?.label).toBe("Direction 1");
  });

  it("refuses a name too long or over lines, your current screen, and a variant that isn't there", async () => {
    const { post, workspace, nameOf } = await asked();
    expect((await post("/api/rename", rename("x".repeat(60)))).status).toBe(202);
    const unreadable = ["x".repeat(61), "two\nlines", "two\u2028lines"].map((name) => rename(name));
    for (const body of [...unreadable, { ...rename("Cozy"), extra: 1 }])
      expect((await post("/api/rename", body)).status).toBe(400);
    const refused = [rename("Mine", "original"), rename("Mine", "run9/1")];
    for (const body of [...refused, { ...rename("Mine"), screen: "gone" }])
      expect((await post("/api/rename", body)).status).toBe(409);
    expect(nameOf("original")).toBe("Current");
    expect(workspace.snapshot().error).toBeNull();
  });

  it("needs the session and this page's origin, like every change", async () => {
    const { call, origin } = await asked();
    const from = (origin: string) => ({
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify(rename("Cozy")),
    });
    expect((await fetch(`${origin}/api/rename`, from(origin))).status).toBe(401);
    expect((await call("/api/rename", from("http://elsewhere.test"))).status).toBe(403);
  });
});
