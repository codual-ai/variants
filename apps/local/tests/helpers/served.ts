import { realpath } from "node:fs/promises";
import path from "node:path";
import type { Find } from "@codual/variants-core";
import type { Renderer } from "@codual/variants-render";
import type { AppFacts, MoreFinds } from "@codual/variants-runner";
import { afterEach, vi } from "vitest";
import { gitIn, tempDir, tempRepo, writeFiles } from "../../../../packages/runner/tests/helpers/repo.js";
import { type Snapshot, snapshotSchema } from "../../src/api.js";
import type { StartRun } from "../../src/server/ask-run.js";
import type { FindPictures } from "../../src/server/find-pictures.js";
import { serveWorkspace } from "../../src/server/http.js";
import { Previews } from "../../src/server/previews.js";
import { SavedReferences } from "../../src/server/saved-references.js";
import { Store } from "../../src/server/store.js";
import { Workspace, type WorkspaceOptions } from "../../src/server/workspace.js";
import { fakeFacts, fakeRenderer, fakeRuns, SCREEN_FILE, SCREEN_ID, SCREEN_TEXT } from "./fakes.js";

const closing: (() => Promise<unknown>)[] = [];
// Closes the newest first: the streams and the server, then the workspace, which finishes saving into its folder.
afterEach(async () => {
  for (const close of closing.splice(0).reverse()) await close();
});

/** A repository holding a one-screen app, with an unrelated file beside it, whose owner git knows by name. */
export async function appRepo() {
  const { repo, baseCommit } = await tempRepo({ [SCREEN_FILE]: SCREEN_TEXT, "README.md": "Sample\n" });
  gitIn(repo, "config", "user.name", "Sample Owner");
  gitIn(repo, "config", "user.email", "owner@example.com");
  return { repo: await realpath(repo), baseCommit };
}

/** A workspace over the app with a fake agent, renderer and facts, kept in `workDir`. */
export async function openWorkspace(
  app: { repo: string },
  workDir: string,
  facts: AppFacts = fakeFacts(),
  startRun?: StartRun,
  options: Pick<WorkspaceOptions, "undoWindowMs" | "writeSample"> & { renderer?: Renderer } = {},
) {
  const { renderer: ownRenderer, ...workspaceOptions } = options;
  const { renderer: drawsAll, jobs } = fakeRenderer();
  const renderer = ownRenderer ?? drawsAll;
  const runs = fakeRuns(app.repo);
  const findInspiration = vi.fn(
    async (_query: string, _signal: AbortSignal, _more?: MoreFinds): Promise<Find[]> => [],
  );
  const workspace = await Workspace.create({
    repo: app.repo,
    workDir,
    facts,
    factsProvider: { readApp: async () => facts },
    store: new Store(workDir),
    previews: new Previews(() => renderer, path.join(workDir, "previews")),
    references: new SavedReferences(path.join(workDir, "references")),
    startRun: startRun ?? runs.startRun,
    findInspiration,
    project: { name: "sample", agent: "Coding agent" },
    // The wait between automatic tries is the policy's to test; here a preview that may be retried is retried at once.
    previewTries: { retryWaitMs: 0 },
    ...workspaceOptions,
  });
  closing.push(() => workspace.close());
  return { workspace, renderer, jobs, findInspiration, ...runs };
}

/** The workspace's first snapshot, from now on, that `matches`: waits on its changes, never on a clock. */
export function snapshotWhere(
  workspace: Workspace,
  matches: (snapshot: Snapshot) => boolean,
): Promise<Snapshot> {
  return new Promise((resolve) => {
    const stop = workspace.subscribe(() => {
      const snapshot = workspace.snapshot();
      if (!matches(snapshot)) return;
      stop();
      resolve(snapshot);
    });
  });
}

/** The workspace served on a free port, with a client signed in to it. */
export async function servedWorkspace(facts?: AppFacts, startRun?: StartRun, pictures?: FindPictures) {
  const app = await appRepo();
  const workDir = await tempDir();
  const opened = await openWorkspace(app, workDir, facts, startRun);
  const clientDir = await tempDir();
  await writeFiles(clientDir, { "index.html": "<!doctype html>", "assets/app.js": "export {};" });
  const server = await serveWorkspace({
    workspace: opened.workspace,
    clientDir,
    previewsDir: path.join(workDir, "previews"),
    port: 0,
    ...(pictures !== undefined && { pictures }),
  });
  closing.push(() => server.close());
  const signedIn = await fetch(server.url, { redirect: "manual" });
  const cookie = (signedIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const origin = new URL(server.url).origin;
  const call = (pathname: string, init: RequestInit = {}) =>
    fetch(`${origin}${pathname}`, { ...init, headers: { cookie, origin, ...init.headers } });
  const post = (pathname: string, body: unknown) =>
    call(pathname, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  /** Puts a variant on a screen's phone, as a page does. */
  const pick = (variant: string, screen = SCREEN_ID) => post("/api/pick", { screen, variant });
  return {
    ...opened,
    pick,
    app,
    workDir,
    server,
    origin,
    cookie,
    signedIn,
    call,
    post,
    snapshots: () => snapshots(call),
  };
}

/** The snapshots the event stream sends, read until one matches. */
async function snapshots(call: (pathname: string) => Promise<Response>) {
  const response = await call("/api/events");
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  if (reader === undefined) throw new Error("The event stream has no body.");
  closing.push(() => reader.cancel());
  let buffered = "";
  return {
    async until(matches: (snapshot: Snapshot) => boolean): Promise<Snapshot> {
      for (;;) {
        const end = buffered.indexOf("\n\n");
        if (end !== -1) {
          const event = buffered.slice(0, end);
          buffered = buffered.slice(end + 2);
          const snapshot = snapshotSchema.parse(JSON.parse(event.replace(/^data: /, "")));
          if (matches(snapshot)) return snapshot;
          continue;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error("The event stream ended.");
        buffered += value;
      }
    },
  };
}
