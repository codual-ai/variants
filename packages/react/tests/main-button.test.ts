import { describe, expect, it } from "vitest";
import { CREATE_TIPS, readReadiness, SAVE_TIPS } from "../src/workspace/main-button.js";

describe("whether a main button can be pressed", () => {
  const ready = { kind: "ready" } as const;
  const failed = { kind: "failed", reason: "No preview.", canLoadAgain: false } as const;
  const input = {
    tips: SAVE_TIPS,
    preview: ready,
    progress: { kind: "idle" },
    noPullRequest: undefined,
  } as const;

  it("is ready once the preview is, and with a note when there is none", () => {
    expect(readReadiness(input)).toEqual({ kind: "ready" });
    expect(readReadiness({ ...input, preview: failed })).toEqual({
      kind: "ready",
      note: "No preview. Check the code changes before saving it.",
    });
    expect(readReadiness({ ...input, tips: CREATE_TIPS, preview: failed })).toEqual({
      kind: "ready",
      note: "No preview. Check the code changes before creating the pull request.",
    });
  });

  it("waits for the preview, in each button's own words, and for its own work", () => {
    const drafting = { kind: "drafting" } as const;
    expect(readReadiness({ ...input, preview: drafting })).toEqual({
      kind: "blocked",
      why: "Wait for the preview to save it",
    });
    expect(readReadiness({ ...input, tips: CREATE_TIPS, preview: drafting })).toEqual({
      kind: "blocked",
      why: "Wait for the preview before creating the pull request.",
    });
    expect(readReadiness({ ...input, progress: { kind: "working" } })).toEqual({ kind: "working" });
  });

  it("says why there is no pull request, unless the preview has something to say", () => {
    const noPullRequest = "This project has no origin remote.";
    expect(readReadiness({ ...input, noPullRequest })).toEqual({ kind: "ready", note: noPullRequest });
    expect(readReadiness({ ...input, preview: failed, noPullRequest })).toEqual({
      kind: "ready",
      note: "No preview. Check the code changes before saving it.",
    });
  });
});
