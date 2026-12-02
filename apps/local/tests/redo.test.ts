import { rm } from "node:fs/promises";
import path from "node:path";
import type { Keep } from "@codual/variants-core";
import { describe, expect, it } from "vitest";
import { gitIn } from "../../../packages/runner/tests/helpers/repo.js";
import { explore, KEEP_TEXT, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { openWorkspace, servedWorkspace } from "./helpers/served.js";

const PNG = Buffer.from("\x89PNG\r\n\x1a\npicture", "latin1").toString("base64");
const IMAGE = { kind: "image", data: PNG, source: "https://example.com/a" } as const;
const LINK = { kind: "link", url: "https://example.com" } as const;
const PART = { kind: "part", screen: SCREEN_ID, part: "stack-v/lazy-list" } as const;
const REDO = { mode: "redo", from: "run1/1" } as const;

/** A workspace whose one round, about a part and sent with references, made run1/1 and run1/2. */
async function oneRound(keep: Keep = KEEP_TEXT) {
  const served = await servedWorkspace();
  const stream = await served.snapshots();
  const finish = async (run: number) => {
    await served.runs[run]!.accept(1, { [SCREEN_FILE]: `export default () => ${run};\n` });
    served.runs[run]!.finish();
    return stream.until(
      (snapshot) => snapshot.asks.length === run + 1 && snapshot.asks[run]?.seconds !== null,
    );
  };
  await served.post("/api/ask", { ...explore(2), selection: PART, keep, references: [IMAGE, LINK] });
  await finish(0);
  return { ...served, stream, finish };
}

describe("a redo", () => {
  it("starts from its variant with the ask that made it, its references and its locks, held near it", async () => {
    const { post, runs, app, stream } = await oneRound();
    const before = (await stream.until(() => true)).fixed;
    expect((await post("/api/ask", REDO)).status).toBe(202);
    expect(runs[1]?.request).toMatchObject({
      mode: "redo",
      count: 1,
      baseCommit: gitIn(app.repo, "rev-parse", "variants/run1/1"),
      ask: "Make the yearly plan stand out",
      selection: { kind: "screen", screen: SCREEN_ID },
      keep: { concept: true, layout: false, look: false, text: true, journey: true },
      references: [IMAGE, LINK],
    });
    expect(runs[1]?.options.parent).toBe("run1/1");
    const asked = await stream.until((snapshot) => snapshot.asks.length === 2);
    expect(asked.asks[1]).toMatchObject({
      mode: "refine",
      quickAsk: "redo",
      from: "run1/1",
      variants: ["run2/1"],
      count: 1,
      seconds: null,
    });
    expect(asked.asks[1]?.references).toHaveLength(2);
    expect(asked.fixed).toEqual(before);
    expect(asked.tree.current).toBe("original");
  });

  it("frees the words only when the ask that made its variant left nothing else free", async () => {
    const onlyText = { concept: false, layout: true, look: true, text: false, journey: false };
    const { post, runs } = await oneRound(onlyText);
    await post("/api/ask", REDO);
    expect(runs[1]?.request.keep).toEqual({ ...onlyText, concept: true, journey: true });
  });

  it("redoes a redo from its own code, still with the first ask, and loads again after a restart", async () => {
    const { post, runs, finish, app, workspace, workDir } = await oneRound();
    await post("/api/ask", REDO);
    await finish(1);
    await post("/api/ask", { mode: "redo", from: "run2/1" });
    expect(runs[2]?.request).toMatchObject({
      mode: "redo",
      ask: "Make the yearly plan stand out",
      baseCommit: gitIn(app.repo, "rev-parse", "variants/run2/1"),
      references: [IMAGE, LINK],
    });
    await finish(2);
    await workspace.close();
    const reopened = (await openWorkspace(app, workDir)).workspace.snapshot();
    expect(reopened.asks.map(({ quickAsk }) => quickAsk)).toEqual([null, "redo", "redo"]);
  });

  it("refuses when a picture it was asked with is gone, saying so, and leaves the screen free to ask", async () => {
    const { post, runs, workDir } = await oneRound();
    await rm(path.join(workDir, "references"), { recursive: true });
    const refused = await post("/api/ask", REDO);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("can't find the pictures this variant was asked with");
    expect(runs).toHaveLength(1);
    expect((await post("/api/ask", explore(2))).status).toBe(202);
  });

  it("refuses your current screen and a variant no ask made, saying why, and waits in the queue", async () => {
    const { post, runs, workspace } = await oneRound();
    const refusal = async (body: unknown) => (await post("/api/ask", body)).text();
    expect(await refusal({ ...REDO, from: "original" })).toContain("put one on the phone first");
    expect(await refusal({ ...REDO, from: "nowhere" })).toContain(
      "doesn't have the ask that made this variant",
    );
    await post("/api/ask", REDO);
    expect((await post("/api/ask", REDO)).status).toBe(202);
    expect(runs).toHaveLength(2);
    expect(workspace.snapshot().queue.asks).toMatchObject([{ quickAsk: "redo", from: "run1/1" }]);
  });

  it("is never a typed ask in disguise: no words, locks or mode of its own", async () => {
    const { post, runs } = await oneRound();
    expect((await post("/api/ask", { ...REDO, text: "Anything" })).status).toBe(400);
    expect((await post("/api/ask", { ...explore(2), quickAsk: "redo" })).status).toBe(400);
    expect(runs).toHaveLength(1);
  });
});
