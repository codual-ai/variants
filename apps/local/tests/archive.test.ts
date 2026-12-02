import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "../src/api.js";
import { FROM_ARCHIVED, NOT_ARCHIVABLE, PICK_ARCHIVED } from "../src/server/archive.js";
import { Store } from "../src/server/store.js";
import { explore, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

/** A round's code, different for each, so one grown from another still changes it. */
const codeOf = (round: number) => ({
  [SCREEN_FILE]: `export default function PaywallScreen() { return ${round}; }\n`,
});
const archive = (rounds: readonly string[], archived = true) => ({ screen: SCREEN_ID, rounds, archived });

/** A served workspace with a round over per start, run1 onward, each with its first variant ready. */
async function roundsFrom(...starts: readonly string[]) {
  const served = await servedWorkspace();
  for (const [index, from] of starts.entries()) {
    await served.post("/api/ask", { ...explore(2), from });
    await served.runs[index]!.accept(1, codeOf(index));
    const over = snapshotWhere(served.workspace, ({ asks }) => asks[index]?.seconds != null);
    served.runs[index]!.finish();
    expect((await over).asks[index]?.id).toBe(`run${index + 1}`);
  }
  return served;
}

/** Two rounds over, run1 and run2, each from your current screen. */
const twoRounds = () => roundsFrom("original", "original");

const countOf = ({ project }: Snapshot) =>
  project.screens[0]?.kind === "screen" ? project.screens[0].variants : 0;

describe("archiving rounds", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps every round and design, moves the phone off it, is kept over a restart, and is restored", async () => {
    const { post, pick, workspace, workDir, app, snapshots } = await twoRounds();
    const other = await snapshots();
    await pick("run1/1");
    const before = workspace.snapshot();
    expect((await post("/api/archive", archive(["run1"]))).status).toBe(202);
    await other.until(({ archived }) => archived.includes("run1"));
    const after = workspace.snapshot();
    expect(after.tree.current).toBe("original");
    expect(after.asks).toEqual(before.asks);
    expect(after.tree.variants).toEqual(before.tree.variants);
    expect(Object.keys(after.details)).toEqual(Object.keys(before.details));
    expect(countOf(after)).toBe(countOf(before) - (before.asks[0]?.variants.length ?? 0));
    await workspace.close();
    const again = await openWorkspace(app, workDir);
    expect(again.workspace.snapshot().archived).toEqual(["run1"]);
    await again.workspace.archive(SCREEN_ID, ["run1"], false);
    expect(again.workspace.snapshot().archived).toEqual([]);
  });

  it("refuses an ask from an archived design, as another window or the chat could send", async () => {
    const { post, workspace } = await twoRounds();
    await post("/api/archive", archive(["run1"]));
    for (const body of [
      { ...explore(2), from: "run1/1" },
      { mode: "redo", from: "run1/1" },
    ]) {
      const asked = await post("/api/ask", body);
      expect(asked.status).toBe(409);
      expect(await asked.text()).toBe(FROM_ARCHIVED);
    }
    expect(workspace.snapshot().asks).toHaveLength(2);
  });

  it("refuses a round being made, and one a running or queued ask grows from, saying why for each", async () => {
    const { post, workspace } = await twoRounds();
    await post("/api/ask", { ...explore(2), from: "run1/1" });
    await post("/api/ask", { ...explore(2), from: "run2/1" });
    const queued = workspace.snapshot().queue.asks[0]!.id;
    expect(workspace.snapshot().notArchivable).toEqual({
      run3: "Can’t be archived while it’s being made",
      run1: "Can’t be archived while a round from it is being made",
      [queued]: "Can’t be archived while it’s in the queue",
      run2: "Can’t be archived while an ask from it is in the queue",
    });
    for (const round of ["run1", "run2", "run3"]) {
      const refused = await post("/api/archive", archive([round]));
      expect(await refused.text()).toBe(NOT_ARCHIVABLE);
    }
    expect(workspace.snapshot().archived).toEqual([]);
  });

  it("refuses a request it can't read and a round that isn't there", async () => {
    const { post } = await twoRounds();
    for (const body of [
      archive([]),
      { ...archive(["run1"]), archived: "yes" },
      { ...archive(["run1"]), extra: 1 },
    ])
      expect((await post("/api/archive", body)).status).toBe(400);
    expect((await post("/api/archive", archive(["run9"]))).status).toBe(409);
  });

  it("changes nothing when it can't be saved, and says so to the page that asked", async () => {
    const { post, pick, workspace } = await twoRounds();
    await pick("run1/1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Store.prototype, "save").mockRejectedValue(new Error("ENOSPC"));
    const failed = await post("/api/archive", archive(["run1"]));
    expect(failed.status).toBe(409);
    expect(await failed.text()).toBe("Codual couldn't save it to disk.");
    expect(workspace.snapshot()).toMatchObject({ archived: [], error: null, tree: { current: "run1/1" } });
  });

  it("reads a workspace saved before rounds could be archived", async () => {
    const { workDir, workspace } = await twoRounds();
    await workspace.close();
    const file = path.join(workDir, "workspace.json");
    const state = JSON.parse(await readFile(file, "utf8"));
    delete state.screens[SCREEN_ID].archived;
    await writeFile(file, JSON.stringify(state));
    expect((await new Store(workDir).load()).screens[SCREEN_ID]?.archived).toEqual([]);
  });

  it("archives only the rounds asked, so a branch grown from one stays on the phone, in asks and in the counts", async () => {
    const { post, pick, workspace } = await roundsFrom("original", "run1/1");
    await pick("run2/1");
    const before = workspace.snapshot();
    expect((await post("/api/archive", archive(["run1"]))).status).toBe(202);
    const after = workspace.snapshot();
    expect(after).toMatchObject({ archived: ["run1"], tree: { current: "run2/1" } });
    expect(countOf(after)).toBe(countOf(before) - (before.asks[0]?.variants.length ?? 0));
    expect((await post("/api/ask", { ...explore(2), from: "run2/1" })).status).toBe(202);
  });

  it("refuses putting an archived design on the phone, as a stale window could", async () => {
    const { post, pick, workspace } = await twoRounds();
    await post("/api/archive", archive(["run1"]));
    const picked = await pick("run1/1");
    expect(picked.status).toBe(409);
    expect(await picked.text()).toBe(PICK_ARCHIVED);
    expect(workspace.snapshot().tree.current).toBe("original");
  });

  it("never lets an ask start from a design archived while it was being taken in", async () => {
    const { workspace } = await twoRounds();
    for (const body of [
      { ...explore(2), from: "run1/1" },
      { mode: "redo", from: "run2/1" },
    ] as const) {
      const round = body.from.split("/")[0]!;
      const asked = workspace.ask(body as never);
      const archived = workspace.archive(SCREEN_ID, [round], true);
      await expect(asked).resolves.toBeDefined();
      await expect(archived).rejects.toThrow(NOT_ARCHIVABLE);
      expect(workspace.snapshot().archived).toEqual([]);
    }
  });

  it("keeps a design put on the phone while a failed save was going on", async () => {
    const { pick, workspace } = await twoRounds();
    await pick("run1/1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    let failSave = (_error: Error) => {};
    vi.spyOn(Store.prototype, "save").mockImplementationOnce(
      () => new Promise((_resolve, reject) => (failSave = reject)),
    );
    const shown = snapshotWhere(workspace, ({ archived }) => archived.includes("run1"));
    const failed = workspace.archive(SCREEN_ID, ["run1"], true);
    await shown;
    await pick("run2/1");
    failSave(new Error("ENOSPC"));
    await expect(failed).rejects.toThrow("Codual couldn't save it to disk.");
    expect(workspace.snapshot()).toMatchObject({ archived: [], tree: { current: "run2/1" } });
  });
});
