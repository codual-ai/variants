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
    [
      { phase: "drawing", startedAt: 0, step: { name: "building", startedAt: 0 } } as const,
      "Building your app",
      true,
    ],
    [{ phase: "writing" } as const, "Writing sample data", true],
  ])("shows %o in words in the card's picture", (preview, words, isSpinning) => {
    renderWorkspace(fakeSource(withDetails({ preview })));
    expect(card("Warm minimal")).toHaveTextContent(words);
    expect(card("Warm minimal").querySelector(".animate-spin") !== null).toBe(isSpinning);
  });

  it("says a card has no preview, in its name and its picture", () => {
    const failed = { phase: "failed", reason: "" } as const;
    renderWorkspace(fakeSource(withDetails({ preview: failed })));
    expect(card("Warm minimal")).toHaveAccessibleName(/, no preview$/);
    expect(card("Warm minimal")).toHaveTextContent("No preview");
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

  it("says why a preview failed, with the code changes", async () => {
    const failed = { phase: "failed", reason: "The simulator took too long." } as const;
    const { user } = renderWorkspace(fakeSource(withDetails({ preview: failed })));
    await user.click(card("Warm minimal"));
    const preview = screen.getByRole("region", { name: "Preview" });
    expect(preview).toHaveTextContent("No preview. The simulator took too long.");
    expect(within(preview).getByRole("link", { name: "See code changes" })).toHaveAttribute(
      "href",
      "/diff/minimal",
    );
    expect(screen.queryByRole("button", { name: /Load again/ })).toBeNull();
  });

  it("says a design crashed, with the crash in the app's words, and no Load again", async () => {
    const crash = "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).";
    const reason = "This design crashed when it opened.";
    const crashed = { phase: "failed", reason, error: crash, brokenIn: "design" } as const;
    const { user } = renderWorkspace(fakeSource(withDetails({ preview: crashed })));
    await user.click(card("Warm minimal"));
    const phone = screen.getByRole("region", { name: "Preview" });
    expect(phone).toHaveTextContent(`No preview. ${reason}`);
    expect(within(phone).getByText(crash).tagName).toBe("PRE");
    expect(within(phone).queryByRole("button", { name: "Load again" })).toBeNull();
  });

  it("offers Load again, on the card and above the phone, once the simulator failed every try", async () => {
    const gaveUp = { phase: "failed", reason: "The simulator didn't respond.", canLoadAgain: true } as const;
    const { source, user } = renderWorkspace(fakeSource(withDetails({ preview: gaveUp })));
    card("Warm minimal");
    await user.click(screen.getByRole("button", { name: "Load again: Warm minimal, Round 1" }));
    expect(source.retryPreview).toHaveBeenCalledWith("minimal");
    await user.click(card("Warm minimal"));
    const phone = screen.getByRole("region", { name: "Preview" });
    expect(phone).toHaveTextContent("No preview. The simulator didn't respond.");
    await user.click(within(phone).getByRole("button", { name: "Load again" }));
    expect(source.retryPreview).toHaveBeenCalledTimes(2);
  });
});
