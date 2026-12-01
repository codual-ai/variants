import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VariantDetails } from "../src/types.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const withDetails = (patch: Partial<VariantDetails>, id = "minimal") => {
  const snapshot = acmeSnapshot();
  const minimal = snapshot.details[id]!;
  const unseen = { ...minimal.screens.ios![0]!, image: null };
  const changed = { ...minimal, screens: { ios: [unseen] }, ...patch };
  return { ...snapshot, details: { ...snapshot.details, [id]: changed } };
};

describe("a round's cards", () => {
  it("says a card's place and preview in its name, with the words inside its picture and no corner badge", () => {
    renderWorkspace(fakeSource(withDetails({ preview: { phase: "drawing", startedAt: Date.now() } })));
    const minimal = card("Warm minimal");
    expect(minimal).toHaveAccessibleName(/^Round 1, Warm minimal, 2 of 2, preview on the way$/);
    expect(minimal).toHaveTextContent("Preview on the way");
    expect(minimal).not.toHaveTextContent(/\d:\d\d/);
    expect(minimal.querySelector("[title]")).toBeNull();
  });

  it.each([
    [{ phase: "waiting", position: 2 } as const, "Preview in line · 2nd", false],
    [{ phase: "blocked", reason: "another Codual window is using it" } as const, "Simulator busy", false],
    [{ phase: "drawing", startedAt: 0 } as const, "Preview on the way", true],
  ])("shows %o in words in the card's picture", (preview, words, isSpinning) => {
    renderWorkspace(fakeSource(withDetails({ preview })));
    expect(card("Warm minimal")).toHaveTextContent(words);
    expect(card("Warm minimal").querySelector(".animate-spin") !== null).toBe(isSpinning);
  });

  it("tries a failed preview again from its card without previewing it, and from the header for all once", async () => {
    const failed = { phase: "failed", reason: "" } as const;
    const { source, user } = renderWorkspace(fakeSource(withDetails({ preview: failed })));
    expect(card("Warm minimal")).toHaveAccessibleName(/, no preview$/);
    await user.click(screen.getByRole("button", { name: "Try again: Warm minimal, Round 1" }));
    expect(source.retryPreview).toHaveBeenCalledWith("minimal");
    expect(card("Warm minimal")).toHaveAttribute("aria-pressed", "false");
    const all = screen.getByRole("button", { name: "1 without a preview · Try again" });
    await user.dblClick(all);
    expect(source.retryPreview).toHaveBeenCalledTimes(2);
  });
});

describe("the preview under the phone", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says when it is taking longer than usual, with no clock", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const startedAt = Date.now();
    const { publish } = renderWorkspace(
      fakeSource(withDetails({ preview: { phase: "drawing", startedAt } })),
    );
    act(() => publish(withDetails({ preview: { phase: "drawing", startedAt } })));
    fireEvent.click(card("Warm minimal"));
    const preview = screen.getByRole("region", { name: "Preview" });
    expect(preview).toHaveTextContent("Preview on the way");
    expect(preview).not.toHaveTextContent(/\d:\d\d/);
    act(() => {
      vi.advanceTimersByTime(130_000);
    });
    expect(preview).toHaveTextContent("Taking longer than usual");
    expect(preview).not.toHaveTextContent(/\d:\d\d/);
  });

  it("says why a preview failed, with Try again and the code changes", async () => {
    const failed = { phase: "failed", reason: "The simulator took too long" } as const;
    const { source, user } = renderWorkspace(fakeSource(withDetails({ preview: failed })));
    await user.click(card("Warm minimal"));
    const preview = screen.getByRole("region", { name: "Preview" });
    expect(preview).toHaveTextContent("No preview: The simulator took too long");
    expect(within(preview).getByRole("link", { name: "See code changes" })).toHaveAttribute(
      "href",
      "/diff/minimal",
    );
    await user.click(within(preview).getByRole("button", { name: "Try again" }));
    expect(source.retryPreview).toHaveBeenCalledWith("minimal");
  });

  it("opens on a real picture: the remembered variant's nearest ancestor while its own isn't drawn", () => {
    const snapshot = withDetails({ preview: { phase: "waiting", position: 1 } });
    renderWorkspace(fakeSource({ ...snapshot, tree: { ...snapshot.tree, current: "minimal" } }));
    expect(screen.getByRole("img", { name: "Your current screen" })).toBeVisible();
  });
});
