import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { estimateStep } from "../src/stage/step-progress.js";
import type { PreviewPhase } from "../src/types.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

/** The workspace with Dark premium on the phone, its preview at `phase`. */
async function showing(phase: PreviewPhase) {
  const snapshot = acmeSnapshot();
  const dark = snapshot.details.dark!;
  const unseen = { ...dark.screens.ios![0]!, image: null };
  const details = { ...snapshot.details, dark: { ...dark, screens: { ios: [unseen] }, preview: phase } };
  const rendered = renderWorkspace(fakeSource({ ...snapshot, details }));
  await rendered.user.click(card("Dark premium"));
  return rendered;
}

describe("how far along a step is", () => {
  const step = { name: "building", startedAt: 1_000, expectedMs: 120_000 } as const;

  it.each([
    [1_000, { kind: "estimated", share: 0, timeLeft: "About 2 minutes left" }],
    [61_000, { kind: "estimated", share: 0.5, timeLeft: "About a minute left" }],
    [99_000, { kind: "estimated", share: 98 / 120, timeLeft: "About 25 seconds left" }],
    [117_000, { kind: "estimated", share: 116 / 120, timeLeft: "Almost done" }],
    [125_000, { kind: "estimated", share: 1, timeLeft: "Almost done" }],
    [130_000, { kind: "overdue" }],
  ])("at %d says %o", (now, expected) => {
    expect(estimateStep(step, now)).toEqual(expected);
  });

  it("doesn't guess before the step has ever been timed", () => {
    expect(estimateStep({ name: "building", startedAt: 0 }, 5_000)).toEqual({ kind: "unknown" });
  });
});

describe("a preview on its way", () => {
  it("says the step on the phone, once, with a bar and about how long is left", async () => {
    const startedAt = Date.now() - 30_000;
    await showing({
      phase: "drawing",
      startedAt,
      step: { name: "building", startedAt, expectedMs: 60_000 },
    });
    const bar = within(preview()).getByRole("progressbar", { name: "Building your app" });
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(50);
    expect(within(preview()).getByText("Building your app")).toBeVisible();
    expect(preview()).toHaveTextContent(/About (30|25) seconds left/);
  });

  it("shows a bar with no amount for an app's first build, and says it takes a while", async () => {
    const startedAt = Date.now();
    await showing({ phase: "drawing", startedAt, step: { name: "building", startedAt } });
    const bar = within(preview()).getByRole("progressbar", { name: "Building your app" });
    expect(bar).not.toHaveAttribute("aria-valuenow");
    expect(preview()).toHaveTextContent("The first build usually takes a few minutes");
  });

  it("says its place in line while others go first", async () => {
    await showing({ phase: "waiting", position: 2, step: { name: "waiting", startedAt: Date.now() } });
    expect(preview()).toHaveTextContent("Finishing another preview");
    expect(preview()).toHaveTextContent("Preview in line · 2nd");
  });
});

describe("a screen with no picture", () => {
  it("has no parts to select", async () => {
    const { user } = await showing({ phase: "drawing", startedAt: Date.now() });
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    expect(within(preview()).queryAllByRole("button", { name: /^Select / })).toEqual([]);
  });
});

describe("Rebuild app", () => {
  it("is a small button above the phone", async () => {
    const { source, user } = await showing({ phase: "ready" });
    await user.hover(screen.getByRole("button", { name: "Rebuild app" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Rebuild app");
    await user.click(screen.getByRole("button", { name: "Rebuild app" }));
    expect(source.rebuildApp).toHaveBeenCalledOnce();
  });

  it("is beside the reason instead when the app itself doesn't build", async () => {
    const { source, user } = await showing({
      phase: "failed",
      reason: "Your app doesn't build.",
      error: "error: cannot find 'Nope' in scope",
      brokenIn: "app",
    });
    // The only one: the small button above the phone gives way to it.
    await user.click(within(preview()).getByRole("button", { name: "Rebuild app" }));
    expect(source.rebuildApp).toHaveBeenCalledOnce();
  });
});
