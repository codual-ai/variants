import { describe, expect, it } from "vitest";
import { readReadiness } from "../src/workspace/main-button.js";

describe("whether Save as branch can be pressed", () => {
  const idle = { kind: "idle" } as const;
  const failed = { kind: "failed", reason: "No preview.", canLoadAgain: false } as const;

  it("is ready once the preview is, and with a note when there is none", () => {
    expect(readReadiness({ preview: { kind: "ready" }, progress: idle, noPullRequest: undefined })).toEqual({
      kind: "ready",
    });
    expect(readReadiness({ preview: failed, progress: idle, noPullRequest: undefined })).toEqual({
      kind: "ready",
      note: "No preview. Check the code changes before saving it.",
    });
  });

  it("waits for the preview, and for its own work", () => {
    expect(
      readReadiness({ preview: { kind: "drafting" }, progress: idle, noPullRequest: undefined }),
    ).toEqual({
      kind: "blocked",
      why: "Wait for the preview to save it",
    });
    expect(
      readReadiness({ preview: { kind: "ready" }, progress: { kind: "working" }, noPullRequest: undefined }),
    ).toEqual({
      kind: "working",
    });
  });

  it("says why there is no pull request, unless the preview has something to say", () => {
    const noPullRequest = "This project has no origin remote.";
    expect(readReadiness({ preview: { kind: "ready" }, progress: idle, noPullRequest })).toEqual({
      kind: "ready",
      note: noPullRequest,
    });
    expect(readReadiness({ preview: failed, progress: idle, noPullRequest })).toEqual({
      kind: "ready",
      note: "No preview. Check the code changes before saving it.",
    });
  });
});
