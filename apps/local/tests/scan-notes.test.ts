import { describe, expect, it } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import type { Snapshot } from "../src/api.js";
import { fakeFacts, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { appRepo, openWorkspace, snapshotWhere } from "./helpers/served.js";

const shownOriginal = (snapshot: Snapshot) => snapshot.details.original?.screens["react-native"]?.[0];

describe("what Codual couldn't read", () => {
  it("says where it stopped reading a screen's layout, in place of its parts", async () => {
    const facts = {
      ...fakeFacts(),
      parts: () => [],
      unreadableLayout: () => ({ file: `src/feed/${SCREEN_FILE}`, line: 120, start: 0, end: 0 }),
    };
    const { workspace } = await openWorkspace(await appRepo(), await tempDir(), facts);
    expect(shownOriginal(workspace.snapshot())?.layoutNote).toBe(
      "Codual can't read this screen's layout yet (PaywallScreen.tsx line 120).",
    );
  });

  it("says quietly when some screens weren't scanned, and says nothing otherwise", async () => {
    const skipped = { truncated: true, unreadable: ["vendor/locked"] };
    const app = await appRepo();
    const large = await openWorkspace(app, await tempDir(), { ...fakeFacts(), skipped });
    expect(large.workspace.snapshot().project.unscanned).toBe(
      "Some screens are missing: the project is too large to read in full; Codual couldn't open vendor/locked",
    );
    const whole = await openWorkspace(app, await tempDir());
    expect(whole.workspace.snapshot().project).not.toHaveProperty("unscanned");
    expect(shownOriginal(whole.workspace.snapshot())).not.toHaveProperty("layoutNote");
  });
});

describe("reopening after Designlane renamed a screen's parts", () => {
  it("opens with the saved asks, and asks about a renamed part without failing", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const first = await openWorkspace(app, workDir);
    const asked = snapshotWhere(first.workspace, (snapshot) => snapshot.asks.length === 1);
    first.workspace.ask({
      text: "Make the list easier to scan",
      quickAsk: null,
      from: "original",
      selection: { kind: "part", screen: SCREEN_ID, part: "stack-v/lazy-list" },
      keep: { concept: false, layout: false, look: false, text: true, journey: true },
      mode: "explore",
      count: 2,
    });
    await asked;
    await first.runs[0]!.accept(1, {
      [SCREEN_FILE]: "export default function PaywallScreen() { return 5; }\n",
    });
    await first.workspace.close();

    const renamed = { ...fakeFacts(), parts: () => [] };
    const reopened = await openWorkspace(app, workDir, renamed);
    const snapshot = reopened.workspace.snapshot();
    expect(snapshot.error).toBeNull();
    expect(snapshot.asks.map((ask) => ask.selection)).toEqual([
      { kind: "part", screen: SCREEN_ID, part: "stack-v/lazy-list" },
    ]);
  });
});
