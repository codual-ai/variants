import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { EXPLORE_COUNT_RULE } from "@codual/variants-core";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { gitIn } from "../../../packages/runner/tests/helpers/repo.js";
import { type PreviewJob, Previews } from "../src/server/previews.js";
import { entryFor } from "../src/server/variant-view.js";
import { explore, fakeFacts, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { openWorkspace, servedWorkspace } from "./helpers/served.js";

const designBranches = (repo: string) =>
  gitIn(repo, "branch", "--list", "design/*", "--format=%(refname:short)");

describe("the local API", () => {
  it("sends the project, the open screen's tree, its parts and its suggestions", async () => {
    const { snapshots } = await servedWorkspace();
    const first = await (await snapshots()).until(() => true);
    expect(first.project).toMatchObject({
      name: "sample",
      branch: "main",
      agent: "Coding agent",
      canFind: true,
    });
    expect(first.screen).toBe(SCREEN_ID);
    expect(first.tree.variants.map((variant) => variant.id)).toEqual(["original"]);
    expect(first.details.original?.screens["react-native"]?.[0]?.regions).toEqual([
      { id: "stack-v/text", label: "Build better habits", rect: null, inCode: true },
      { id: "stack-v/lazy-list", label: "Middle area", rect: null, inCode: true },
    ]);
    expect(first.suggestions.map((suggestion) => suggestion.text)).toEqual([
      "Rewrite the headline",
      "Try a grid instead of a list",
      "Make the yearly plan stand out",
      "Try different layouts",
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
    expect(shown.tree.variants.map((variant) => variant.id)).not.toContain("run1/2");
    expect(JSON.stringify(shown)).not.toContain("couldn't get this one working");
    expect(shown.details["run1/1"]).toMatchObject({
      name: "Direction 1",
      summary: "Bets on direction 1.",
      isFixing: false,
    });

    runs[0]!.fail(3, "Stopped.");
    runs[0]!.finish();
    const finished = await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);
    expect(finished.asks[0]?.seconds).toBeGreaterThanOrEqual(0);
    expect(finished.asks[0]?.ended).toBe("interrupted");
    await expect.poll(() => runs[0]?.closed).toBe(true);
  });

  it("shows a variant the agent is fixing as still going, then rejected and replaced in its ask", async () => {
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
    runs[0]!.replace(3, 1);
    const replaced = await stream.until((snapshot) => snapshot.details["run1/3"] !== undefined);
    expect(replaced.asks[0]).toMatchObject({ count: 2, variants: ["run1/2", "run1/3"] });
    expect(JSON.stringify(replaced)).not.toContain("Still too close");
    expect(replaced.tree.variants.find((variant) => variant.id === "run1/3")?.status.state).toBe("drafting");
  });

  it("draws the screen's current code as soon as it opens, before any ask", async () => {
    const { snapshots } = await servedWorkspace();
    const stream = await snapshots();
    const shown = await stream.until(
      (snapshot) => snapshot.details.original?.screens["react-native"]?.[0]?.image != null,
    );
    expect(shown.asks).toHaveLength(0);
  });

  it("draws the branch's new code when an ask starts the tree again while the first drawing is under way", async () => {
    const { post, snapshots, renderer, app } = await servedWorkspace();
    const render = renderer.render;
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderer.render = async function* (job) {
      renderer.render = render;
      await released;
      yield* render(job);
    };
    const stream = await snapshots();
    await writeFile(
      path.join(app.repo, SCREEN_FILE),
      "export default function PaywallScreen() { return 3; }\n",
    );
    gitIn(app.repo, "commit", "--quiet", "--all", "-m", "Change the screen");
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    release();
    await stream.until((snapshot) => snapshot.details.original?.screens["react-native"]?.[0]?.image != null);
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
      src: expect.stringMatching(/^\/api\/previews\/[0-9a-f]{24}\.png$/),
      seconds: 1.2,
    });
    const original = shown.details.original?.screens["react-native"]?.[0]?.image;
    expect(original?.src).not.toBe(image?.src);
    const png = await call(image?.src ?? "");
    expect(png.headers.get("content-type")).toBe("image/png");
    expect((await call(`/api/previews/${"0".repeat(24)}.png`)).status).toBe(404);
    expect(jobs.at(-1)).toMatchObject({ entry: "variants-screen.tsx", component: "default" });
    expect(jobs.at(-1)?.files).toEqual({
      [SCREEN_FILE]: "export default function PaywallScreen() { return 2; }\n",
      "variants-screen.tsx": entryFor(fakeFacts().screens()[0]!),
    });
  });

  it("previews a variant for its agent before it is accepted, and shows that same picture after", async () => {
    const { post, snapshots, runs, jobs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.details.original?.screens["react-native"]?.[0]?.image != null);
    const text = "export default function PaywallScreen() { return 9; }\n";
    const preview = await runs[0]!.options.preview?.(new Map([[SCREEN_FILE, text]]));
    expect(preview).toEqual({ png: Buffer.from([137, 80, 78, 71]) });
    expect(jobs.at(-1)?.files[SCREEN_FILE]).toBe(text);
    const drawn = jobs.length;
    await runs[0]!.accept(1, { [SCREEN_FILE]: text });
    await stream.until((snapshot) => snapshot.details["run1/1"]?.screens["react-native"]?.[0]?.image != null);
    expect(jobs).toHaveLength(drawn);
  });

  it("tells the agent why its variant's preview couldn't be drawn", async () => {
    const { post, snapshots, runs, renderer } = await servedWorkspace();
    renderer.render = async function* (job) {
      yield { variantId: job.variants[0]?.id ?? "", error: "Cannot find 'Plan' in scope" };
    };
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(await runs[0]!.options.preview?.(new Map([[SCREEN_FILE, "export {};\n"]]))).toEqual({
      error: "Cannot find 'Plan' in scope",
    });
  });

  it("has no preview for the agent when the renderer can't start", async () => {
    // The screen's preview starts the renderer as the workspace opens, so it has to fail from the start.
    const ready = vi.spyOn(Previews.prototype, "ready").mockResolvedValue(false);
    onTestFinished(() => ready.mockRestore());
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    expect(await runs[0]!.options.preview?.(new Map([[SCREEN_FILE, "export {};\n"]]))).toBeUndefined();
  });

  it("draws a preview the simulator failed again by itself, never one whose code failed", async () => {
    const draw = Previews.prototype.render;
    const codeOf = (job: PreviewJob) => job.files[SCREEN_FILE] ?? "";
    let isSimulatorDown = true;
    const render = vi.spyOn(Previews.prototype, "render").mockImplementation(async function (
      this: Previews,
      job,
    ) {
      if (codeOf(job).includes("return 1;") && isSimulatorDown) {
        isSimulatorDown = false;
        return { ok: false, error: "simctl io didn't finish within 30 s." };
      }
      if (codeOf(job).includes("return 2;"))
        return { ok: false, error: "Paywall.tsx:1:40: Unexpected token" };
      return draw.call(this, job);
    });
    onTestFinished(() => render.mockRestore());
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const variant = (number: number) => ({
      [SCREEN_FILE]: `export default function PaywallScreen() { return ${number}; }\n`,
    });
    // The last preview drawn: nothing else draws after it to say the simulator is fine again.
    await runs[0]!.accept(2, variant(2));
    await runs[0]!.accept(1, variant(1));
    const settled = await stream.until(
      (snapshot) =>
        snapshot.details["run1/1"]?.preview?.phase === "ready" &&
        snapshot.details["run1/2"]?.preview?.phase === "failed",
    );
    expect(settled.details["run1/2"]?.preview).toMatchObject({ reason: "This design's code doesn't build." });
    const triesOf = (number: number) =>
      render.mock.calls.filter(([job]) => codeOf(job).includes(`return ${number};`)).length;
    expect([triesOf(1), triesOf(2)]).toEqual([2, 1]);
  });

  it("says a design crashed, in the app's words, without drawing it again by itself", async () => {
    const crash = "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).";
    const render = vi.spyOn(Previews.prototype, "render").mockResolvedValue({ ok: false, error: crash });
    onTestFinished(() => render.mockRestore());
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n" });
    const crashed = await stream.until((snapshot) => snapshot.details["run1/1"]?.preview?.phase === "failed");
    expect(crashed.details["run1/1"]?.preview).toEqual({
      phase: "failed",
      reason: "This design crashed when it opened.",
      error: crash,
      brokenIn: "design",
    });
    const tries = render.mock.calls.filter(([job]) => job.files[SCREEN_FILE]?.includes("return 1;"));
    expect(tries).toHaveLength(1);
  });

  it("offers Load again only once the simulator failed every automatic try, restarting it before the last", async () => {
    const draw = Previews.prototype.render;
    let isSimulatorDown = true;
    const render = vi.spyOn(Previews.prototype, "render").mockImplementation(async function (
      this: Previews,
      job,
    ) {
      const code = job.files[SCREEN_FILE] ?? "";
      if (code.includes("return 1;") && isSimulatorDown)
        return { ok: false, error: "Metro exited with code 1." };
      if (code.includes("return 2;")) return { ok: false, error: "Paywall.tsx:1:40: Unexpected token" };
      return draw.call(this, job);
    });
    onTestFinished(() => render.mockRestore());
    const restart = vi.spyOn(Previews.prototype, "restart");
    onTestFinished(() => restart.mockRestore());
    const { post, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const variant = (number: number) => ({
      [SCREEN_FILE]: `export default function PaywallScreen() { return ${number}; }\n`,
    });
    await runs[0]!.accept(2, variant(2));
    await runs[0]!.accept(1, variant(1));
    const givenUp = await stream.until(
      (snapshot) =>
        snapshot.details["run1/1"]?.preview?.phase === "failed" &&
        "canLoadAgain" in snapshot.details["run1/1"].preview,
    );
    expect(givenUp.details["run1/1"]?.preview).toEqual({
      phase: "failed",
      reason: "The simulator didn't respond.",
      canLoadAgain: true,
    });
    expect(givenUp.details["run1/2"]?.preview).toEqual({
      phase: "failed",
      reason: "This design's code doesn't build.",
      error: "Paywall.tsx:1:40: Unexpected token",
      brokenIn: "design",
    });
    const triesOf = (number: number) =>
      render.mock.calls.filter(([job]) => job.files[SCREEN_FILE]?.includes(`return ${number};`)).length;
    expect([triesOf(1), triesOf(2), restart.mock.calls.length]).toEqual([4, 1, 1]);
    isSimulatorDown = false;
    await post("/api/preview/retry", { variant: "run1/1" });
    await stream.until((snapshot) => snapshot.details["run1/1"]?.preview?.phase === "ready");
    expect((await post("/api/preview/retry", { variant: "run1/3" })).status).toBe(409);
    expect((await post("/api/preview/retry", { variant: "" })).status).toBe(400);
  });

  it("refines with one variant, from the variant shown", async () => {
    const { post, snapshots, runs, app } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 3; }\n" });
    await stream.until((snapshot) => snapshot.tree.variants[1]?.status.state === "accepted");
    runs[0]!.finish();
    await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);
    await post("/api/ask", {
      ...explore(0),
      mode: "refine",
      count: undefined,
      from: "run1/1",
      text: "Bigger price",
    });
    const refined = await stream.until((snapshot) => snapshot.asks.length === 2);
    expect(runs[1]?.request.count).toBe(1);
    expect(runs[1]?.request.baseCommit).toBe(gitIn(app.repo, "rev-parse", "variants/run1/1"));
    expect(refined.tree.variants.at(-1)).toMatchObject({ id: "run2/1", parent: "run1/1" });
  });

  it("puts a variant on the phone once it has passed, and tells only the page that asked why not", async () => {
    const { post, pick, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const refused = await pick("run1/2");
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("couldn't save what's on the phone");
    await runs[0]!.accept(2, { [SCREEN_FILE]: "export default function PaywallScreen() { return 4; }\n" });
    await pick("run1/2");
    expect((await stream.until((snapshot) => snapshot.tree.current === "run1/2")).error).toBeNull();
  });

  it("saves a variant as its own branch, once, or says why it won't", async () => {
    const { post, snapshots, runs, app, workDir } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const variantText = "export default function PaywallScreen() { return 6; }\n";
    await runs[0]!.accept(1, { [SCREEN_FILE]: variantText });
    gitIn(app.repo, "branch", "design");
    await post("/api/use", { variant: "run1/1" });
    expect((await stream.until((snapshot) => snapshot.error !== null)).error).toContain(
      "Your branch named design",
    );

    gitIn(app.repo, "branch", "--delete", "design");
    await writeFile(path.join(app.repo, SCREEN_FILE), "unsaved work\n");
    await post("/api/rename", { screen: SCREEN_ID, variant: "run1/1", name: "Plans first" });
    await post("/api/use", { variant: "run1/1" });
    const saved = await stream.until((snapshot) => "run1/1" in snapshot.saved);
    expect(saved.saved).toEqual({ "run1/1": "design/plans-first" });
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe("unsaved work\n");
    expect(gitIn(app.repo, "show", `design/plans-first:${SCREEN_FILE}`)).toBe(variantText.trim());

    expect((await post("/api/use", { variant: "run1/1" })).status).toBe(202);
    expect(designBranches(app.repo)).toBe("design/plans-first");
    const reopened = await openWorkspace(app, workDir);
    expect(reopened.workspace.snapshot().saved).toEqual({ "run1/1": "design/plans-first" });
    await reopened.workspace.use("run1/1");
    expect(designBranches(app.repo)).toBe("design/plans-first");
    await expect(reopened.workspace.undoUse("run1/1")).rejects.toThrow("saved last");

    gitIn(app.repo, "branch", "--delete", "--force", "design/plans-first");
    await (await snapshots()).until((snapshot) => !("run1/1" in snapshot.saved));
    await post("/api/use", { variant: "run1/1" });
    await stream.until((snapshot) => "run1/1" in snapshot.saved);
    expect(designBranches(app.repo)).toBe("design/plans-first");
  });

  it("applies a variant, then a refine of it after you merge, and starts again from your branch", async () => {
    const { post, pick, snapshots, runs, app } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const used = "export default function PaywallScreen() { return 'used'; }\n";
    await runs[0]!.accept(1, { [SCREEN_FILE]: used });
    await pick("run1/1");
    await post("/api/use", { variant: "run1/1" });
    const first = await stream.until((snapshot) => "run1/1" in snapshot.saved || snapshot.error !== null);
    expect(first.error).toBeNull();
    gitIn(app.repo, "merge", "--quiet", "--ff-only", "design/direction-1");
    runs[0]!.finish();
    await stream.until((snapshot) => snapshot.asks[0]?.seconds !== null);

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
    const second = await stream.until((snapshot) => "run2/1" in snapshot.saved || snapshot.error !== null);
    expect(second.error).toBeNull();
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(used);

    gitIn(app.repo, "merge", "--quiet", "--ff-only", "design/direction-1-2");
    expect(await readFile(path.join(app.repo, SCREEN_FILE), "utf8")).toBe(refined);
    for (const run of runs) run.finish();
    await stream.until((snapshot) => snapshot.asks.every((ask) => ask.seconds !== null));
    await post("/api/ask", explore(2));
    const fresh = await stream.until(
      (snapshot) => snapshot.asks.length === 1 && snapshot.asks[0]?.id === "run3",
    );
    expect(runs[2]?.request.baseCommit).toBe(gitIn(app.repo, "rev-parse", "HEAD"));
    expect(fresh.tree.variants.map((variant) => variant.id)).toEqual(["original", "run3/1", "run3/2"]);
  });

  it("won't fix the last free one of Layout, Colors & type and Text", async () => {
    const { post } = await servedWorkspace();
    const refused = await post("/api/fixed", { aspect: "layout", fixed: true });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("room to explore");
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
    expect((await post("/api/open", { screen: "" })).status).toBe(400);
    expect((await post("/api/nothing", {})).status).toBe(404);
  });

  it.each([0, 1, 6])("refuses an explore of %i variants, saying how many it makes", async (count) => {
    const { post, runs } = await servedWorkspace();
    const refused = await post("/api/ask", explore(count));
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe(EXPLORE_COUNT_RULE);
    expect(runs).toHaveLength(0);
  });

  it("takes up to 4 reference images or links with an ask, hands them to its run, and keeps them for later", async () => {
    const { post, call, runs, snapshots, workDir } = await servedWorkspace();
    const stream = await snapshots();
    const image = { kind: "image", data: Buffer.from("\xff\xd8\xff\xe0jpg", "latin1").toString("base64") };
    const link = { kind: "link", url: "https://example.com" };
    const notImage = { kind: "image", data: Buffer.from("<svg></svg>").toString("base64") };
    expect(
      (await post("/api/ask", { ...explore(2), references: [image, link, link, link, link] })).status,
    ).toBe(400);
    expect((await post("/api/ask", { ...explore(2), references: [notImage] })).status).toBe(400);
    expect((await post("/api/ask", { ...explore(2), references: [image, link] })).status).toBe(202);
    expect(runs[0]?.request.references).toEqual([image, link]);
    const asked = await stream.until((snapshot) => snapshot.asks.length === 1);
    const [saved, savedLink] = asked.asks[0]?.references ?? [];
    expect(savedLink).toEqual(link);
    expect(JSON.stringify(asked.asks[0])).not.toContain(image.data);
    const src = saved?.kind === "image" ? saved.src : "";
    expect(src).toMatch(/^\/api\/references\/[0-9a-f]{64}\.jpeg$/);
    const served = await call(src);
    expect(served.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await served.arrayBuffer()).toString("base64")).toBe(image.data);
    expect(await readdir(path.join(workDir, "references"))).toEqual([src.split("/").at(-1)]);
  });

  it("serves only saved reference images, by their content's name", async () => {
    const { call } = await servedWorkspace();
    expect((await call(`/api/references/${"a".repeat(64)}.png`)).status).toBe(404);
    expect((await call("/api/references/..%2Fworkspace.json")).status).toBe(404);
    expect((await call("/api/references/../workspace.json")).status).toBe(404);
  });

  it("searches with your agent, answers with its finds, and stops it when the page stops waiting", async () => {
    const { post, call, findInspiration, workspace } = await servedWorkspace();
    const find = {
      title: "Calm onboarding",
      url: "https://example.com/onboarding",
      why: "One question per screen.",
    };
    findInspiration.mockResolvedValueOnce([find]);
    const found = await post("/api/find", { query: "  onboarding screens " });
    expect(found.status).toBe(202);
    expect(await found.json()).toEqual([find]);
    expect(findInspiration).toHaveBeenLastCalledWith(
      "onboarding screens",
      expect.any(AbortSignal),
      undefined,
    );
    expect(found.headers.get("content-security-policy")).toContain("img-src 'self' data:;");

    findInspiration.mockRejectedValueOnce(new Error("codex couldn't search."));
    expect((await post("/api/find", { query: "cards" })).status).toBe(409);
    expect(workspace.snapshot().error).toBeNull();
    expect((await post("/api/find", { query: " " })).status).toBe(400);

    findInspiration.mockImplementationOnce(
      (_query, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", reject)),
    );
    const leaving = new AbortController();
    const waiting = call("/api/find", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "cards" }),
      signal: leaving.signal,
    }).catch(() => undefined);
    await expect.poll(() => findInspiration.mock.calls.length).toBe(3);
    leaving.abort();
    await waiting;
    await expect.poll(() => findInspiration.mock.calls[2]?.[1].aborted).toBe(true);
  });
});
