import { act, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_ANSWER } from "../src/workspace/pending-action.js";
import { acmeSnapshot } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

const mainButton = (name: string) => within(preview()).getByRole("button", { name });

describe("each design's main button", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves another design while one is still saving, each keeping its own progress", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(mainButton("Save as branch"));
    await user.click(card("Warm minimal"));
    expect(mainButton("Save as branch")).not.toHaveAttribute("aria-disabled");
    await user.click(mainButton("Save as branch"));
    expect(source.use.mock.calls).toEqual([["dark"], ["minimal"]]);
    expect(mainButton("Saving…")).toHaveAttribute("aria-disabled", "true");

    act(() => publish({ ...acmeSnapshot(), saved: { minimal: "design/warm-minimal" } }));
    expect(mainButton("Copy branch")).toBeVisible();
    await user.click(card("Dark premium"));
    expect(mainButton("Saving…")).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps a refusal with the design it was for", async () => {
    const { source, user } = renderWorkspace();
    source.use.mockResolvedValueOnce({ ok: false, reason: "Paywall.tsx has a conflict." });
    await user.click(card("Dark premium"));
    await user.click(mainButton("Save as branch"));
    expect(await within(preview()).findByRole("alert")).toHaveTextContent("Paywall.tsx has a conflict.");
    await user.click(card("Warm minimal"));
    expect(within(preview()).queryByRole("alert")).not.toBeInTheDocument();
    expect(mainButton("Save as branch")).not.toHaveAttribute("aria-disabled");
  });

  it("blames no design for an error while two are on their way, since it can't say whose it is", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(mainButton("Save as branch"));
    await user.click(card("Warm minimal"));
    await user.click(mainButton("Save as branch"));
    act(() => publish({ ...acmeSnapshot(), error: "Something went wrong." }));
    expect(within(preview()).queryByRole("alert")).not.toBeInTheDocument();
    expect(mainButton("Saving…")).toHaveAttribute("aria-disabled", "true");
  });

  it("gives up on each design's save on its own, a minute after it was sent", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(mainButton("Save as branch"));
    act(() => vi.advanceTimersByTime(30_000));
    await user.click(card("Warm minimal"));
    await user.click(mainButton("Save as branch"));
    act(() => vi.advanceTimersByTime(31_000));
    expect(mainButton("Saving…")).toHaveAttribute("aria-disabled", "true");
    await user.click(card("Dark premium"));
    expect(within(preview()).getByRole("alert")).toHaveTextContent(NO_ANSWER);
  });

  it("lets an ask go while a design is saving", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(mainButton("Save as branch"));
    expect(mainButton("Redo")).not.toHaveAttribute("aria-disabled");
    await user.click(mainButton("Redo"));
    expect(source.ask).toHaveBeenCalledWith({ mode: "redo", from: "dark" });
  });
});
