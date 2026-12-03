import { describe, expect, it } from "vitest";
import { readReadiness } from "../src/workspace/main-button.js";

describe("whether Save as branch can be pressed", () => {
  const idle = { kind: "idle" } as const;

  it("is ready once the preview is, and with a note when there is none", () => {
    expect(readReadiness({ preview: { kind: "ready" }, progress: idle })).toEqual({ kind: "ready" });
    const failed = { kind: "failed", reason: "No preview.", canLoadAgain: false } as const;
    expect(readReadiness({ preview: failed, progress: idle })).toEqual({
      kind: "ready",
      note: "No preview. Check the code changes before saving it.",
    });
  });

  it("waits for the preview, and for its own work", () => {
    expect(readReadiness({ preview: { kind: "drafting" }, progress: idle })).toEqual({
      kind: "blocked",
      why: "Wait for the preview to save it",
    });
    expect(readReadiness({ preview: { kind: "ready" }, progress: { kind: "working" } })).toEqual({
      kind: "working",
    });
  });
});
