import { describe, expect, it, vi } from "vitest";
import { API, REFUSED } from "../../src/api.js";
import { type Answer, variantsActions, type WorkspaceTransport } from "../../src/client/workspace-source.js";
import { SNAPSHOT } from "./snapshot.js";

const LOST = "Lost the workspace.";

/** A source over a transport that answers each post with the next of `answers`, and the posts it was sent. */
function over(answers: (Answer | Error)[], isInUse = () => true) {
  const post = vi.fn<WorkspaceTransport["post"]>(async () => {
    const next = answers.shift() ?? { status: 200, body: "{}" };
    if (next instanceof Error) throw next;
    return next;
  });
  return { ...variantsActions(SNAPSHOT, { post, isInUse }, LOST), post };
}

describe("a source over another program's transport", () => {
  it("posts each action to its path and reads the ask's id from the answer", async () => {
    const { source, post } = over([{ status: 200, body: JSON.stringify({ id: "r7", variants: [] }) }]);
    expect(await source.ask({ mode: "redo", from: "dark" })).toEqual({ ok: true, askId: "r7" });
    expect(post).toHaveBeenLastCalledWith(API.ask, { mode: "redo", from: "dark" });
    await source.star?.("paywall", "dark", true);
    expect(post).toHaveBeenLastCalledWith(API.star, { screen: "paywall", variant: "dark", starred: true });
  });

  it("shows a failure above the ask box, but leaves a refusal's reason to the snapshot", async () => {
    const { source } = over([
      { status: REFUSED, body: "That design is archived." },
      { status: 500, body: "Broken." },
      new Error("unreachable"),
    ]);
    expect(await source.use("dark")).toEqual({ ok: false, reason: "That design is archived." });
    expect(source.snapshot().error).toBeNull();
    expect(await source.use("dark")).toEqual({ ok: false, reason: "Broken." });
    expect(source.snapshot().error).toBe("Broken.");
    expect(await source.use("dark")).toEqual({ ok: false, reason: LOST });
    expect(source.snapshot().error).toBe(LOST);
  });

  it("fails an ask whose answer it can't read, instead of throwing", async () => {
    const { source } = over([{ status: 200, body: "not json" }]);
    const outcome = await source.ask({ mode: "redo", from: "dark" });
    expect(outcome).toMatchObject({ ok: false });
    expect(source.snapshot().error).toMatch(/can't read/);
  });

  it("keeps saying what's on the phone after a transport that throws", async () => {
    const post = vi
      .fn<WorkspaceTransport["post"]>()
      .mockImplementationOnce(() => {
        throw new Error("thrown");
      })
      .mockResolvedValue({ status: 202, body: "null" });
    const { source } = variantsActions(SNAPSHOT, { post, isInUse: () => true }, LOST);
    source.pick("paywall", "dark");
    await vi.waitFor(() => expect(source.snapshot().error).toBe(LOST));
    source.pick("paywall", "minimal");
    await vi.waitFor(() =>
      expect(post).toHaveBeenLastCalledWith(API.pick, { screen: "paywall", variant: "minimal" }),
    );
  });

  it("says what's on the phone only while its window is in use", async () => {
    let isInUse = false;
    const { source, post, sayAgain } = over([], () => isInUse);
    source.pick("paywall", "dark");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(post).not.toHaveBeenCalled();
    isInUse = true;
    sayAgain();
    await vi.waitFor(() =>
      expect(post).toHaveBeenCalledWith(API.pick, { screen: "paywall", variant: "dark" }),
    );
  });
});
