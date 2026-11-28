import { describe, expect, it } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { appRepo, openWorkspace } from "./helpers/served.js";

const never = new AbortController().signal;

describe("finding inspiration in the workspace", () => {
  it("runs one search at a time, and closing stops the last and waits for it to clean up", async () => {
    const { workspace, findInspiration } = await openWorkspace(await appRepo(), await tempDir());
    expect(workspace.snapshot().project.canFind).toBe(true);
    let cleaned = false;
    findInspiration.mockImplementation(
      (_query, signal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () =>
            setTimeout(() => {
              cleaned = true;
              reject(new Error("Stopped."));
            }, 20),
          ),
        ),
    );
    const first = workspace.find("cards", never).catch(() => "stopped");
    void workspace.find("cards again", never).catch(() => undefined);
    expect(await first).toBe("stopped");
    cleaned = false;
    await workspace.close();
    expect(cleaned).toBe(true);
  });
});
