import { describe, expect, it } from "vitest";
import { gitIn } from "../../../packages/runner/tests/helpers/repo.js";
import { designCommitsSchema, type Snapshot } from "../src/api.js";
import { explore, SCREEN_FILE } from "./helpers/fakes.js";
import { servedWorkspace } from "./helpers/served.js";

const isDrawn = (id: string) => (snapshot: Snapshot) =>
  snapshot.details[id]?.screens["react-native"]?.[0]?.image != null;

describe("a design's commits", () => {
  it("says where a design is in the app's git: the commit it grew from, and its own", async () => {
    const served = await servedWorkspace();
    const repo = served.app.repo;
    const base = gitIn(repo, "rev-parse", "HEAD");
    const stream = await served.snapshots();
    await served.post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const designed = "export default function PaywallScreen() { return 1; }\n";
    await served.runs[0]!.accept(1, { [SCREEN_FILE]: designed });
    await stream.until(isDrawn("run1/1"));
    // The user's code moves on; the design still grew from where it was.
    gitIn(repo, "commit", "--allow-empty", "--quiet", "--message", "Later work");

    const response = await served.call("/api/commits?variant=run1%2F1");
    expect(response.status).toBe(200);
    const commits = designCommitsSchema.parse(await response.json());
    expect(commits.base).toBe(base);
    expect(gitIn(repo, "show", `${commits.design}:${SCREEN_FILE}`)).toBe(designed.trim());
  });

  it("refuses a design that doesn't exist", async () => {
    const served = await servedWorkspace();
    const response = await served.call("/api/commits?variant=nope");
    expect(response.status).toBe(409);
    expect(await response.text()).toBe("That variant isn't ready yet.");
  });
});
