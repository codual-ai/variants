import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { entryFor } from "../src/server/variant-view.js";
import { fakeFacts, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

const KEEP_TEXT = { layout: false, look: false, text: true, journey: true };
const explore = (count: number) => ({
  text: "Make the yearly plan stand out",
  quickAsk: null,
  from: "original",
  selection: { kind: "screen", screen: SCREEN_ID },
  keep: KEEP_TEXT,
  mode: "explore",
  count,
});

describe("the local API", () => {
  it("sends the project, the open screen's tree, its parts and its suggestions", async () => {
    const { snapshots } = await servedWorkspace();
    const first = await (await snapshots()).until(() => true);
    expect(first.project).toMatchObject({ name: "sample", branch: "main", agent: "Coding agent" });
    expect(first.screen).toBe(SCREEN_ID);
    expect(first.tree.variants.map((variant) => variant.id)).toEqual(["original"]);
    expect(first.details.original?.screens["react-native"]?.[0]?.regions).toEqual([
      { id: "stack-v/text", label: "Build better habits", rect: null },
      { id: "stack-v/lazy-list", label: "List", rect: null },
    ]);
    expect(first.suggestions.map((suggestion) => suggestion.text)).toEqual([
      "Rewrite the headline",
      "Try a grid instead of a list",
      "Make the yearly plan stand out",
      "Give me a range of layouts",
    ]);
  });

  it("answers an ask with a run from the commit you're on, and streams its progress", async () => {
    const { post, snapshots, runs, app } = await servedWorkspace();
    const stream = await snapshots();
    expect((await post("/api/ask", explore(3))).status).toBe(202);
    const asked = await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(runs[0]?.request).toMatchObject({
      baseCommit: app.baseCommit,
      count: 3,
      platform: "react-native",
    });
    expect(asked.asks[0]).toMatchObject({
      mode: "explore",
      variants: ["run1/1", "run1/2", "run1/3"],
      seconds: null,
    });

    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n" });
    runs[0]!.fail(2, "The agent couldn't get this one working.");
    const shown = await stream.until(
      (snapshot) => snapshot.details["run1/1"]?.screens["react-native"]?.[0]?.image !== null,
    );
    expect(shown.tree.variants.find((variant) => variant.id === "run1/2")?.status).toEqual({
      state: "failed",
      reason: "The agent couldn't get this one working.",
    });
    expect(shown.details["run1/1"]).toMatchObject({
      name: "Direction 1",
      summary: "Bets on direction 1.",
      isFixing: false,
    });

    runs[0]!.fail(3, "Stopped.");
    runs[0]!.finish();
    const finished = await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);
    expect(finished.asks[0]?.seconds).toBeGreaterThanOrEqual(0);
    await expect.poll(() => runs[0]?.closed).toBe(true);
  });

  it("shows a variant the agent is fixing as still going, then skipped with its reason", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    runs[0]!.reject(1, ["Too close to the current design."], 1);
    const fixing = await stream.until((snapshot) => snapshot.details["run1/1"]?.isFixing === true);
    expect(fixing.tree.variants.find((variant) => variant.id === "run1/1")?.status).toEqual({
      state: "drafting",
    });
    runs[0]!.reject(1, ["Still too close.", "Change the order of sections."], 0);
    const skipped = await stream.until((snapshot) => snapshot.details["run1/1"]?.isFixing === false);
    expect(skipped.tree.variants.find((variant) => variant.id === "run1/1")?.status).toEqual({
      state: "rejected",
      reason: "Still too close. Change the order of sections.",
    });
  });

  it("explores with one variant, unlike a refine", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    expect((await post("/api/ask", explore(1))).status).toBe(202);
    const asked = await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(runs[0]?.request).toMatchObject({ mode: "explore", count: 1 });
    expect(asked.asks[0]).toMatchObject({ mode: "explore", variants: ["run1/1"] });
  });

  it("serves a rendered preview, and only previews it rendered", async () => {
    const { post, snapshots, runs, call, jobs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 2; }\n" });
    const shown = await stream.until(
      (snapshot) =>
        snapshot.details["run1/1"]?.screens["react-native"]?.[0]?.image != null &&
        snapshot.details.original?.screens["react-native"]?.[0]?.image != null,
    );
    const image = shown.details["run1/1"]?.screens["react-native"]?.[0]?.image;
    expect(image).toMatchObject({
      kind: "real",
      src: expect.stringMatching(/^\/api\/previews\/[0-9a-f]{24}\.png$/),
      seconds: 1.2,
    });
    const original = shown.details.original?.screens["react-native"]?.[0]?.image;
    expect(original?.src).not.toBe(image?.src);
    const png = await call(image?.src ?? "");
    expect(png.headers.get("content-type")).toBe("image/png");
    expect((await call(`/api/previews/${"0".repeat(24)}.png`)).status).toBe(404);
    expect(jobs.at(-1)).toMatchObject({ entry: "variance-screen.tsx", component: "default" });
    expect(jobs.at(-1)?.files).toEqual({
      [SCREEN_FILE]: "export default function PaywallScreen() { return 2; }\n",
      "variance-screen.tsx": entryFor(fakeFacts().screens()[0]!),
    });
  });

  it("refines with one variant, from the variant shown", async () => {
    const { post, snapshots, runs, app } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 3; }\n" });
    await stream.until((snapshot) => snapshot.tree.variants[1]?.status.state === "accepted");
    await post("/api/ask", {
      ...explore(0),
      mode: "refine",
      count: undefined,
      from: "run1/1",
      text: "Bigger price",
    });
    const refined = await stream.until((snapshot) => snapshot.asks.length === 2);
    expect(runs[1]?.request.count).toBe(1);
    expect(runs[1]?.request.baseCommit).toBe(gitIn(app.repo, "rev-parse", "variance/run1/1"));
    expect(refined.tree.variants.at(-1)).toMatchObject({ id: "run2/1", parent: "run1/1" });
  });

  it("picks a variant, and says why it can't pick one that hasn't passed", async () => {
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await post("/api/pick", { variant: "run1/2" });
    expect((await stream.until((snapshot) => snapshot.error !== null)).error).toContain("not accepted");
    await runs[0]!.accept(2, { [SCREEN_FILE]: "export default function PaywallScreen() { return 4; }\n" });
    await post("/api/pick", { variant: "run1/2" });
    expect((await stream.until((snapshot) => snapshot.tree.current === "run1/2")).error).toBeNull();
  });

  it("uses a variant in your code, or says why it won't", async () => {
    const { post, snapshots, runs, app, call } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const variantText = "export default function PaywallScreen() { return 6; }\n";
    await runs[0]!.accept(1, { [SCREEN_FILE]: variantText });
    await writeFile(path.join(app.repo, SCREEN_FILE), "unsaved work\n");
    await post("/api/use", { variant: "run1/1" });
    expect((await stream.until((snapshot) => snapshot.error !== null)).error).toContain(
      "uncommitted changes",
    );

    gitIn(app.repo, "checkout", "--", SCREEN_FILE);
    await post("/api/use", { variant: "run1/1" });
    const used = await stream.until((snapshot) => snapshot.used !== null);
    expect(used.used).toEqual({ variant: "run1/1", diffUrl: "/api/diff?variant=run1%2F1" });
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(variantText);
    expect(await (await call(used.used!.diffUrl)).text()).toContain(
      "+export default function PaywallScreen() { return 6; }",
    );
  });

  it("uses a variant, then a refine of it after you commit, and starts again from your branch", async () => {
    const { post, snapshots, runs, app } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const used = "export default function PaywallScreen() { return 'used'; }\n";
    await runs[0]!.accept(1, { [SCREEN_FILE]: used });
    await post("/api/pick", { variant: "run1/1" });
    await post("/api/use", { variant: "run1/1" });
    const first = await stream.until(
      (snapshot) => snapshot.used?.variant === "run1/1" || snapshot.error !== null,
    );
    expect(first.error).toBeNull();
    gitIn(app.repo, "commit", "--quiet", "--all", "-m", "Use run1/1");

    await post("/api/ask", {
      ...explore(0),
      mode: "refine",
      count: undefined,
      from: "run1/1",
      text: "Warmer",
    });
    await stream.until((snapshot) => snapshot.asks.length === 2);
    const refined = "export default function PaywallScreen() { return 'refined'; }\n";
    await runs[1]!.accept(1, { [SCREEN_FILE]: refined });
    await post("/api/use", { variant: "run2/1" });
    const second = await stream.until(
      (snapshot) => snapshot.used?.variant === "run2/1" || snapshot.error !== null,
    );
    expect(second.error).toBeNull();
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(refined);

    gitIn(app.repo, "commit", "--quiet", "--all", "-m", "Use run2/1");
    for (const run of runs) run.finish();
    await stream.until((snapshot) => snapshot.asks.every((ask) => ask.seconds !== null));
    await post("/api/ask", explore(2));
    const fresh = await stream.until(
      (snapshot) => snapshot.asks.length === 1 && snapshot.asks[0]?.id === "run3",
    );
    expect(runs[2]?.request.baseCommit).toBe(gitIn(app.repo, "rev-parse", "HEAD"));
    expect(fresh.tree.variants.map((variant) => variant.id)).toEqual(["original", "run3/1", "run3/2"]);
  });

  it("refuses a request body over the limit", async () => {
    const { post } = await servedWorkspace();
    expect((await post("/api/open", { screen: "x".repeat(70 * 1024) })).status).toBe(413);
  });

  it("asks about a screen whose parts can't be read, as one whole", async () => {
    const { post, snapshots, runs } = await servedWorkspace({ ...fakeFacts(), parts: () => [] });
    const stream = await snapshots();
    const first = await stream.until(() => true);
    expect(first.details.original?.screens["react-native"]?.[0]?.regions).toEqual([]);
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 7; }\n" });
    const accepted = await stream.until((snapshot) => snapshot.tree.variants[1]?.status.state === "accepted");
    expect(accepted.error).toBeNull();
  });

  it("refuses a request it can't read", async () => {
    const { post } = await servedWorkspace();
    expect((await post("/api/ask", { ...explore(9) })).status).toBe(400);
    expect((await post("/api/ask", { ...explore(0) })).status).toBe(400);
    expect((await post("/api/open", { screen: "" })).status).toBe(400);
    expect((await post("/api/nothing", {})).status).toBe(404);
  });
});

describe("reopening Variance", () => {
  it("shows earlier rounds, and fails variants that were still drafting when it stopped", async () => {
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
    expect(reopened.tree.variants.map((variant) => variant.status.state)).toEqual([
      "built",
      "accepted",
      "failed",
    ]);
    expect(reopened.asks[0]?.seconds).not.toBeNull();
  });
});
