import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PreviewPhase, SelfFix, VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

const CRASH = "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).";
const CRASHED: PreviewPhase = {
  phase: "failed",
  reason: "This design crashed when it opened.",
  error: CRASH,
  brokenIn: "design",
};

/** The paywall with Dark premium as the source sends it: without its picture unless it was fixed. */
function withDark(selfFix: SelfFix | undefined, preview: PreviewPhase = CRASHED): VariantsSnapshot {
  const snapshot = acmeSnapshot();
  const dark = snapshot.details.dark!;
  const isShown = selfFix?.kind === "fixed";
  const screens = Object.fromEntries(
    Object.entries(dark.screens).map(([platform, shown]) => [
      platform,
      isShown ? shown : shown.map((each) => ({ ...each, image: null })),
    ]),
  );
  const changed = {
    ...dark,
    screens,
    ...(!isShown && { preview }),
    ...(selfFix !== undefined && { selfFix }),
  };
  const project = { ...snapshot.project, github: { ok: true, repo: "acme/habits" } } as const;
  return { ...snapshot, project, details: { ...snapshot.details, dark: changed } };
}

/** The workspace with Dark premium on the phone. */
async function showing(snapshot: VariantsSnapshot) {
  const rendered = renderWorkspace(fakeSource(snapshot));
  await rendered.user.click(card("Dark premium"));
  return rendered;
}

const inPreview = (text: string) => within(preview()).getByText(text);
const barButton = (name: string) => within(preview()).queryByRole("button", { name });

/** Fix it as the black main button, with Create pull request beside it as an outline one that can be pressed. */
function expectFixBeside() {
  const create = barButton("Create pull request");
  expect(create).toHaveClass("border");
  expect(create).not.toHaveAttribute("aria-disabled");
  expect(barButton("Fix it")).not.toHaveClass("border");
  expect(barButton("Load again")).toBeNull();
}

describe("a design that crashed when it opened", () => {
  it("says the agent is fixing it, with Fix it off and Create pull request still on", async () => {
    const { source, user } = await showing(withDark({ kind: "fixing", error: CRASH }));
    expect(card("Dark premium")).toHaveAccessibleName(/, fixing$/);
    expect(
      inPreview("Fixing this design… The agent has the error and is fixing its own code."),
    ).toBeVisible();
    expect(inPreview(CRASH)).toBeVisible();
    expect(barButton("Fix it")).toHaveAttribute("aria-disabled", "true");
    await user.hover(barButton("Fix it")!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("The agent is fixing this design.");
    await user.click(barButton("Fix it")!);
    expect(source.fixDesign).not.toHaveBeenCalled();
    expect(barButton("Create pull request")).not.toHaveAttribute("aria-disabled");
  });

  it("shows a fixed design as it is, with a quiet line under its why and no Fix it", async () => {
    await showing(withDark({ kind: "fixed", tries: 1 }));
    expect(within(preview()).getByRole("img", { name: "Dark premium" })).toBeVisible();
    expect(inPreview("near-black with gold accents")).toBeVisible();
    expect(inPreview("Fixed by the agent.")).toBeVisible();
    expect(barButton("Fix it")).toBeNull();
    expect(barButton("Create pull request")).not.toHaveClass("border");
  });

  it("says when the pull request or saved branch made before the fix still has the crash", async () => {
    const { publish } = await showing(
      withDark({ kind: "fixed", tries: 1, unfixedCopy: { kind: "pullRequest" } }),
    );
    expect(inPreview("Fixed here. Its pull request doesn't have the fix yet.")).toBeVisible();
    const branch = { kind: "branch", branch: "design/dark-premium" } as const;
    act(() => publish(withDark({ kind: "fixed", tries: 1, unfixedCopy: branch })));
    expect(
      inPreview("Fixed here. Its saved branch design/dark-premium doesn't have the fix yet."),
    ).toBeVisible();
  });

  it("says it couldn't fix it, and offers Fix it again beside Create pull request", async () => {
    const { source, user } = await showing(withDark({ kind: "gaveUp" }));
    expect(card("Dark premium")).toHaveAccessibleName(/, couldn't fix it$/);
    expect(
      inPreview("Couldn't fix this design. The agent tried, and it still has this error."),
    ).toBeVisible();
    expect(inPreview(CRASH)).toBeVisible();
    expectFixBeside();
    await user.click(barButton("Fix it")!);
    expect(source.fixDesign).toHaveBeenCalledWith("dark");
  });

  it("says a design stopped working, and Fix it starts one run until the agent is fixing it", async () => {
    const { source, publish, user } = await showing(withDark({ kind: "stoppedWorking" }));
    expect(card("Dark premium")).toHaveAccessibleName(/, stopped working$/);
    expect(
      inPreview(
        "This design stopped working. It crashes when it opens now. Fix it starts a new agent run to repair it.",
      ),
    ).toBeVisible();
    expect(inPreview(CRASH)).toBeVisible();
    expectFixBeside();
    source.fixDesign.mockResolvedValue({ ok: true });
    await user.click(barButton("Fix it")!);
    expect(source.fixDesign).toHaveBeenCalledWith("dark");
    expect(barButton("Starting…")).toBeVisible();
    act(() => publish(withDark({ kind: "fixing", error: CRASH })));
    expect(barButton("Fix it")).toHaveAttribute("aria-disabled", "true");
  });

  it("says why when Fix it is refused, and offers it again", async () => {
    const { source, user } = await showing(withDark({ kind: "stoppedWorking" }));
    source.fixDesign.mockResolvedValue({ ok: false, reason: "This design isn't one Fix it can repair now." });
    await user.click(barButton("Fix it")!);
    expect(await within(preview()).findByText("This design isn't one Fix it can repair now.")).toBeVisible();
    expect(barButton("Fix it")).not.toHaveAttribute("aria-disabled");
  });

  it("offers Fix it, and no Load again, for a crash nothing has fixed yet, and the pull request still works", async () => {
    const { source, user } = await showing(withDark(undefined));
    expectFixBeside();
    await user.click(barButton("Create pull request")!);
    expect(source.planPullRequest).toHaveBeenCalledWith("dark");
  });

  it("leaves a preview that failed for another reason as it was, with no Fix it", async () => {
    const reason = "Previews need an iOS simulator runtime. Install one in Xcode's settings.";
    await showing(withDark(undefined, { phase: "failed", reason }));
    expect(inPreview(`No preview. ${reason}`)).toBeVisible();
    expect(screen.queryByText(CRASH)).toBeNull();
    expect(barButton("Fix it")).toBeNull();
    expect(barButton("Create pull request")).not.toHaveClass("border");
  });
});

describe("a design that doesn't build", () => {
  it("shows the compiler's errors with Fix it, which starts a run", async () => {
    const error = "Paywall.swift:12:5: cannot find 'PlanRow' in scope";
    const reason = "This design's code doesn't build.";
    const { source, user } = await showing(
      withDark(undefined, { phase: "failed", reason, error, brokenIn: "design" }),
    );
    expect(inPreview(`No preview. ${reason}`)).toBeVisible();
    expect(inPreview(error)).toBeVisible();
    expectFixBeside();
    await user.click(barButton("Fix it")!);
    expect(source.fixDesign).toHaveBeenCalledWith("dark");
  });
});

describe("an app that doesn't build", () => {
  it("shows where, with Copy error in place of Fix it", async () => {
    const error = "Garden/PlantStore.swift:3:5: error: cannot find 'Nope' in scope";
    const reason = "Your app doesn't build.";
    const { user } = await showing(withDark(undefined, { phase: "failed", reason, error, brokenIn: "app" }));
    expect(inPreview(`No preview. ${reason}`)).toBeVisible();
    expect(inPreview(error)).toBeVisible();
    expect(barButton("Fix it")).toBeNull();
    await user.click(barButton("Copy error")!);
    expect(await navigator.clipboard.readText()).toBe(error);
    expect(barButton("Copied")).toBeVisible();
  });
});
