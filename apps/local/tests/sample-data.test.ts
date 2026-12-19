import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Renderer, SAMPLE_PREVIEW } from "@codual/variants-render";
import type { SampleRequest } from "@codual/variants-runner";
import { describe, expect, it, vi } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { askRequestSchema, type Snapshot } from "../src/api.js";
import { MAX_SAMPLE_TRIES } from "../src/server/sample-data.js";
import { ROOT_ID } from "../src/server/snapshot.js";
import type { Workspace } from "../src/server/workspace.js";
import { explore, fakeFacts, fakeRenderer, SCREEN_FILE, SCREEN_TEXT } from "./helpers/fakes.js";
import { appRepo, openWorkspace, snapshotWhere } from "./helpers/served.js";

const NEEDS_PREVIEW = "Codual couldn't build PaywallScreen without arguments; add a #Preview to its file.";
const sample = (plan: string) => `#Preview("${SAMPLE_PREVIEW}") { PaywallScreen(plan: ${plan}) }`;
const WORKS = sample("yearly");

const facts = fakeFacts();
const swiftui = {
  ...facts,
  screens: () => facts.screens().map((each) => ({ ...each, framework: "swiftui" as const })),
};

/** Draws a file holding `WORKS`; one with another preview doesn't compile, and one with none needs one. */
function pickyRenderer() {
  const { renderer, jobs } = fakeRenderer();
  const picky: Renderer = {
    ...renderer,
    async *render(job) {
      const text = job.files[job.entry] ?? "";
      if (text.includes(WORKS)) return yield* renderer.render(job);
      jobs.push(job);
      const error = text.includes("#Preview")
        ? "Paywall.swift:3:1: cannot find 'missing' in scope"
        : NEEDS_PREVIEW;
      for (const { id } of job.variants) yield { variantId: id, error };
    },
  };
  return { renderer: picky, jobs };
}

const phaseOf = (snapshot: Snapshot, id = ROOT_ID) => snapshot.details[id]?.preview?.phase;

async function settledWhere(workspace: Workspace, matches: (snapshot: Snapshot) => boolean) {
  return matches(workspace.snapshot()) ? workspace.snapshot() : snapshotWhere(workspace, matches);
}

/** The app opened with an agent that answers with `answers` in turn, the last one again and again. */
async function opened(answers: readonly string[], app?: { repo: string }, workDir?: string) {
  const project = app ?? (await appRepo());
  const folder = workDir ?? (await tempDir());
  let next = 0;
  const writeSample = vi.fn(async (_request: SampleRequest, _signal: AbortSignal) => {
    const answer = answers[Math.min(next, answers.length - 1)];
    next += 1;
    if (answer === undefined) throw new Error("The agent couldn't write sample data.");
    return answer;
  });
  const { renderer, jobs } = pickyRenderer();
  const open = await openWorkspace(project, folder, swiftui, undefined, { writeSample, renderer });
  return { ...open, jobs, writeSample, app: project, workDir: folder };
}

describe("sample data", () => {
  it("is written as a screen that needs it opens, outside the app, and used again without asking", async () => {
    const first = await opened([WORKS]);
    await settledWhere(first.workspace, (snapshot) => {
      const preview = snapshot.details[ROOT_ID]?.preview;
      return preview?.phase === "writing" && preview.step?.name === "writing";
    });
    await settledWhere(first.workspace, (snapshot) => phaseOf(snapshot) === "ready");
    expect(first.writeSample).toHaveBeenCalledTimes(1);
    expect(first.writeSample.mock.calls[0]?.[0]).toMatchObject({ file: SCREEN_FILE, view: "PaywallScreen" });
    expect(await readFile(path.join(first.app.repo, SCREEN_FILE), "utf8")).toBe(SCREEN_TEXT);
    expect(await readdir(path.join(first.workDir, "samples"))).toHaveLength(1);
    await first.workspace.close();

    await writeFile(path.join(first.app.repo, "README.md"), "Changed\n");
    const again = await opened([WORKS], first.app, first.workDir);
    await settledWhere(again.workspace, (snapshot) => phaseOf(snapshot) === "ready");
    expect(again.writeSample).not.toHaveBeenCalled();
  });

  it("goes back to the agent with what went wrong", async () => {
    const { workspace, writeSample } = await opened([sample("missing"), WORKS]);
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    expect(writeSample).toHaveBeenCalledTimes(2);
    const { failed } = writeSample.mock.calls[1]![0];
    expect(failed).toEqual({
      code: sample("missing"),
      error: expect.stringContaining("cannot find 'missing'"),
    });
  });

  it.each([
    ["never compiles", [sample("missing")], MAX_SAMPLE_TRIES],
    ["never has a preview", ["struct Sample {}"], MAX_SAMPLE_TRIES],
    ["never shows the screen", [`#Preview("${SAMPLE_PREVIEW}") { Text("PaywallScreen") }`], MAX_SAMPLE_TRIES],
    ["never comes", [], 1],
  ])("says the screen needs a #Preview when it %s, and keeps none", async (_why, answers, tries) => {
    const { workspace, writeSample, workDir } = await opened(answers);
    const failed = await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "failed");
    expect(failed.details[ROOT_ID]?.preview).toMatchObject({
      reason: expect.stringContaining("need a #Preview"),
    });
    expect(writeSample).toHaveBeenCalledTimes(tries);
    expect(await readdir(path.join(workDir, "samples")).catch(() => [])).toEqual([]);
  });

  it("is written once for a screen opened again meanwhile, and not for one left before its turn", async () => {
    const id = swiftui.screens()[0]!.id;
    const other = { ...swiftui.screens()[0]!, id: "ios:Other", name: "Other" };
    const two = { ...swiftui, screens: () => [...swiftui.screens(), other] };
    const answers: ((code: string) => void)[] = [];
    const writeSample = vi.fn(() => new Promise<string>((resolve) => answers.push(resolve)));
    const { renderer } = pickyRenderer();
    const open = { writeSample, renderer };
    const { workspace } = await openWorkspace(await appRepo(), await tempDir(), two, undefined, open);
    await vi.waitFor(() => expect(writeSample).toHaveBeenCalledTimes(1));
    await workspace.open(other.id);
    const waiting = await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "writing");
    // The other screen's is still being written, so this one waits with a bar of its own.
    expect(waiting.details[ROOT_ID]?.preview).toMatchObject({ step: { name: "waiting" } });
    await workspace.open(id);
    expect(phaseOf(workspace.snapshot())).toBe("writing");
    answers[0]?.(WORKS);
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    expect(writeSample).toHaveBeenCalledTimes(1);
  });

  it("is written again once when the screen is opened again while its sample data fails", async () => {
    const { workspace, writeSample } = await opened([sample("missing"), WORKS]);
    const { id } = swiftui.screens()[0]!;
    await vi.waitFor(() => expect(writeSample).toHaveBeenCalledTimes(1), { interval: 1 });
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "drawing");
    await workspace.open(id);
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    expect(writeSample).toHaveBeenCalledTimes(2);
  });

  it("draws a design again once the sample data that broke it is written again", async () => {
    const first = await opened([WORKS]);
    await settledWhere(first.workspace, (snapshot) => phaseOf(snapshot) === "ready");
    await first.workspace.ask(askRequestSchema.parse(explore(2)));
    await first.runs[0]!.accept(1, { [SCREEN_FILE]: "struct Warm {}\n" });
    await settledWhere(first.workspace, (snapshot) => phaseOf(snapshot, "run1/1") === "ready");
    first.runs[0]!.finish();
    await first.workspace.close();
    const samples = path.join(first.workDir, "samples");
    const [file = ""] = await readdir(samples);
    await writeFile(path.join(samples, file), sample("missing"));
    await writeFile(path.join(first.app.repo, "README.md"), "Changed\n");

    const again = await opened([WORKS], first.app, first.workDir);
    await vi.waitFor(() => {
      expect(again.writeSample).toHaveBeenCalledTimes(1);
      const snapshot = again.workspace.snapshot();
      expect([phaseOf(snapshot), phaseOf(snapshot, "run1/1")]).toEqual(["ready", "ready"]);
    });
    expect(again.jobs.at(-1)?.files[SCREEN_FILE]).toContain(WORKS);
    expect(again.runs).toHaveLength(0);
  });

  it("is in a design's screen too", async () => {
    const { workspace, runs, jobs } = await opened([WORKS]);
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot) === "ready");
    await workspace.ask(askRequestSchema.parse(explore(2)));
    await runs[0]!.accept(1, { [SCREEN_FILE]: "struct Warm {}\n" });
    await settledWhere(workspace, (snapshot) => phaseOf(snapshot, "run1/1") === "ready");
    expect(jobs.at(-1)?.files[SCREEN_FILE]).toBe(`struct Warm {}\n\n\n${WORKS}\n`);
  });

  it("stops the agent as Codual closes", async () => {
    const app = await appRepo();
    const writeSample = vi.fn(
      (_request: SampleRequest, signal: AbortSignal) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("Stopped.")));
        }),
    );
    const { renderer } = pickyRenderer();
    const { workspace } = await openWorkspace(app, await tempDir(), swiftui, undefined, {
      writeSample,
      renderer,
    });
    await vi.waitFor(() => expect(writeSample).toHaveBeenCalled());
    await workspace.close();
    expect(writeSample.mock.calls[0]?.[1].aborted).toBe(true);
    expect(workspace.snapshot().error).toBeNull();
  });
});
