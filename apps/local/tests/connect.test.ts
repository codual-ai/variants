import { afterEach, describe, expect, it, vi } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { REFUSED } from "../src/api.js";
import { API, connectToProject } from "../src/connect.js";
import { sessionFileFor, writeSessionFile } from "../src/session-file.js";
import { SCREEN_ID } from "./helpers/fakes.js";
import { servedWorkspace } from "./helpers/served.js";

const WAIT_MS = 2_000;

afterEach(() => {
  vi.unstubAllEnvs();
});

/** A served workspace whose session file is where a running `variants` keeps it, in a home folder of its own. */
async function runningWorkspace() {
  vi.stubEnv("HOME", await tempDir());
  const served = await servedWorkspace();
  await writeSessionFile(sessionFileFor(served.app.repo), served.server.session);
  return served;
}

describe("connectToProject", () => {
  it("finds no workspace in a project where none is running", async () => {
    const served = await servedWorkspace();
    vi.stubEnv("HOME", await tempDir());
    expect(await connectToProject(served.app.repo, WAIT_MS)).toBeUndefined();
  });

  it("follows the running workspace's snapshots and acts as its page does", async () => {
    const served = await runningWorkspace();
    const connection = await connectToProject(served.app.repo, WAIT_MS);
    if (connection === undefined) throw new Error("Expected the running workspace.");
    try {
      const first = await connection.next(() => true);
      expect(first.screen).toBe(SCREEN_ID);
      expect(first.fixed.look).toBe(true);
      const refused = await connection.request(API.rename, {
        screen: SCREEN_ID,
        variant: "missing",
        name: "x",
      });
      expect(refused.status).toBe(REFUSED);
      expect(refused.body).not.toBe("");
      expect(await connection.request(API.fixed, { aspect: "text", fixed: false })).toEqual({
        status: 202,
        body: "null",
      });
      await connection.post(API.fixed, { aspect: "look", fixed: false });
      // Other snapshots, such as GitHub's status once checked, can come first.
      for await (const snapshot of connection.snapshots()) if (!snapshot.fixed.look) break;
      await expect(connection.get("//example.com/")).rejects.toThrow("isn't a workspace path");
      expect(new TextDecoder().decode(await connection.get("/"))).toContain("<!doctype html>");
    } finally {
      await connection.close();
    }
  });

  it("ends its snapshots once the workspace stops", async () => {
    const served = await runningWorkspace();
    const connection = await connectToProject(served.app.repo, WAIT_MS);
    if (connection === undefined) throw new Error("Expected the running workspace.");
    const seen: string[] = [];
    for await (const snapshot of connection.snapshots()) {
      seen.push(snapshot.screen);
      await served.server.close();
    }
    expect(seen).toEqual([SCREEN_ID]);
  });

  it("ends its snapshots once the connection closes", async () => {
    const served = await runningWorkspace();
    const connection = await connectToProject(served.app.repo, WAIT_MS);
    if (connection === undefined) throw new Error("Expected the running workspace.");
    const seen: string[] = [];
    for await (const snapshot of connection.snapshots()) {
      seen.push(snapshot.screen);
      await connection.close();
    }
    expect(seen).toEqual([SCREEN_ID]);
  });
});
