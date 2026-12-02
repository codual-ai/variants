import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Store } from "../src/server/store.js";
import { explore, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

const star = (starred: boolean, variant = "run1/1") => ({ screen: SCREEN_ID, variant, starred });

/** A served workspace with an ask for two variants still running. */
async function asked() {
  const served = await servedWorkspace();
  const stream = await served.snapshots();
  await served.post("/api/ask", explore(2));
  await stream.until((snapshot) => snapshot.asks.length === 1);
  return { ...served, stream };
}

describe("starring a variant", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows on every page, leaves the phone alone, and is kept on disk while the variant is", async () => {
    const { post, stream, snapshots, workspace, workDir, app, runs } = await asked();
    const other = await snapshots();
    const { current } = workspace.snapshot().tree;
    expect((await post("/api/star", star(true))).status).toBe(202);
    for (const page of [stream, other]) await page.until(({ starred }) => starred.includes("run1/1"));
    expect((await post("/api/star", star(true, "run1/2"))).status).toBe(202);
    expect((await post("/api/star", star(false, "run1/2"))).status).toBe(202);
    expect(workspace.snapshot().starred).toEqual(["run1/1"]);
    expect(workspace.snapshot().tree.current).toBe(current);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    await stream.until(({ tree }) => tree.variants.some(({ status }) => status.state === "accepted"));
    await post("/api/star", star(true, "run1/2"));
    await workspace.close();
    expect((await new Store(workDir).load()).screens[SCREEN_ID]?.starred).toEqual(["run1/1", "run1/2"]);
    // The variant still drafting as Codual stopped is gone, and leaves the stars with it.
    expect((await openWorkspace(app, workDir)).workspace.snapshot().starred).toEqual(["run1/1"]);
  });

  it("refuses a request it can't read, your current screen and a variant that isn't there", async () => {
    const { post, workspace } = await asked();
    for (const body of [
      { ...star(true), starred: "yes" },
      { ...star(true), extra: 1 },
    ])
      expect((await post("/api/star", body)).status).toBe(400);
    for (const body of [star(true, "original"), star(true, "run9/1"), { ...star(true), screen: "gone" }])
      expect((await post("/api/star", body)).status).toBe(409);
    expect(workspace.snapshot().starred).toEqual([]);
    expect(workspace.snapshot().error).toBeNull();
  });

  it("goes back when it can't be saved, and says so to the page that asked", async () => {
    const { post, workspace } = await asked();
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Only saves holding the star fail, so a preview's save meanwhile can't take the failure.
    const save = Store.prototype.save;
    vi.spyOn(Store.prototype, "save").mockImplementation(function (this: Store, state) {
      const isStarred = state.screens[SCREEN_ID]?.starred.includes("run1/1") === true;
      return isStarred ? Promise.reject(new Error("ENOSPC")) : save.call(this, state);
    });
    const failed = await post("/api/star", star(true));
    expect(failed.status).toBe(409);
    expect(await failed.text()).toBe("Codual couldn't save it to disk.");
    expect(workspace.snapshot().starred).toEqual([]);
    expect(workspace.snapshot().error).toBeNull();
  });

  it("keeps another window's star of the same design when one window's save fails", async () => {
    const { workspace, workDir } = await asked();
    vi.spyOn(console, "error").mockImplementation(() => {});
    let failSave = (_error: Error) => {};
    vi.spyOn(Store.prototype, "save").mockImplementationOnce(
      () => new Promise((_resolve, reject) => (failSave = reject)),
    );
    const shown = snapshotWhere(workspace, ({ starred }) => starred.includes("run1/1"));
    const failed = workspace.star(SCREEN_ID, "run1/1", true);
    const saved = workspace.star(SCREEN_ID, "run1/1", true);
    // Shown before it's saved, so the first save is under way.
    await shown;
    failSave(new Error("ENOSPC"));
    await expect(failed).rejects.toThrow("Codual couldn't save it to disk.");
    await saved;
    expect(workspace.snapshot().starred).toEqual(["run1/1"]);
    await workspace.close();
    expect((await new Store(workDir).load()).screens[SCREEN_ID]?.starred).toEqual(["run1/1"]);
  });

  it("reads a workspace saved before stars were kept", async () => {
    const { workDir, workspace } = await asked();
    await workspace.close();
    const file = path.join(workDir, "workspace.json");
    const state = JSON.parse(await readFile(file, "utf8"));
    delete state.screens[SCREEN_ID].starred;
    await writeFile(file, JSON.stringify(state));
    expect((await new Store(workDir).load()).screens[SCREEN_ID]?.starred).toEqual([]);
  });
});
