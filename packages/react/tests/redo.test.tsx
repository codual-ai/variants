import { QUEUE_FULL } from "@codual/variants-core/browser";
import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { fakeSource, variant } from "./helpers/acme.js";
import { scopeChip } from "./helpers/ask-chips.js";
import { preview, renderWorkspace, versionsButton } from "./helpers/render.js";
import { roundFrom, row, workspaceOf } from "./helpers/rounds.js";

const FIRST = roundFrom("a", "original", { count: 2, variants: ["a1", "a2"], references: [] });
const redoRound = (id: string, patch: Partial<Ask> = {}) =>
  roundFrom(id, "a1", { mode: "refine", quickAsk: "redo", references: [], ...patch });
const REDO_TIP = "Makes another take on this design. This one stays.";
const redo = () => within(preview()).getByRole("button", { name: "Redo" });
const section = (round: string) => screen.getByRole("region", { name: round });
const askBox = () => screen.getByRole("textbox", { name: "Your ask" });
const onPhone = (asks: readonly Ask[] = [FIRST], current = "a1") => fakeSource(workspaceOf(asks, current));

/** FIRST, still running, with its first variant drafting on the phone. */
function drafting(): VariantsSnapshot {
  const base = workspaceOf([{ ...FIRST, seconds: null }], "a1");
  const draft = variant("a1", "original", { state: "drafting" });
  return {
    ...base,
    tree: { ...base.tree, variants: base.tree.variants.map((each) => (each.id === "a1" ? draft : each)) },
  };
}

describe("Redo", () => {
  it("asks for another take on the variant on the phone with one click, touching nothing else", async () => {
    const { source, user } = renderWorkspace(onPhone());
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    await user.type(askBox(), "My own words");
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.type(screen.getByRole("textbox", { name: "Link" }), "https://example.com/mine{Enter}");
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(within(preview()).getByRole("button", { name: "Select Plans" }));
    const before = scopeChip().textContent;
    vi.mocked(source.pick).mockClear();
    await user.hover(redo());
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Makes another take on this design. This one stays.",
    );
    await user.click(redo());
    expect(source.ask).toHaveBeenCalledExactlyOnceWith({ mode: "redo", from: "a1" });
    expect(askBox()).toHaveValue("My own words");
    expect(screen.getByRole("radio", { name: "Refine" })).toBeChecked();
    expect(within(screen.getByRole("list", { name: "References" })).getAllByRole("listitem")).toHaveLength(1);
    expect(scopeChip().textContent).toBe(before);
    expect(source.fix).not.toHaveBeenCalled();
    expect(source.pick).not.toHaveBeenCalled();
    expect(screen.getByRole("img", { name: "Look a1" })).toBeVisible();
  });

  it("is offered for a variant, beside Save as branch, and not for your current screen", () => {
    const { publish } = renderWorkspace(onPhone([FIRST], "original"));
    expect(screen.queryByRole("button", { name: "Redo" })).not.toBeInTheDocument();
    act(() => publish({ ...workspaceOf([FIRST], "a1"), screen: "home" }));
    expect(redo().nextElementSibling).toHaveTextContent("Save as branch");
  });

  it("waits for room in a full queue, and for its variant to be drafted, saying which", async () => {
    const queued = [1, 2, 3, 4, 5].map((each) => redoRound(`q${each}`, { variants: [], seconds: null }));
    const full = workspaceOf([FIRST, redoRound("r", { seconds: null })], "a1");
    const { source, publish, user } = renderWorkspace(
      fakeSource({ ...full, queue: { asks: queued, isHeld: false } }),
    );
    const tip = () => screen.findByRole("tooltip");
    await user.hover(redo());
    expect(await tip()).toHaveTextContent(QUEUE_FULL);
    await user.click(redo());
    await user.unhover(redo());
    act(() => publish(drafting()));
    await user.hover(redo());
    expect(await tip()).toHaveTextContent("Wait for this variant to be drafted, or show another one.");
    await user.click(redo());
    expect(redo()).toHaveAttribute("aria-disabled", "true");
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("is off quietly while Codual takes it, keeping its tip, and the send button doesn't spin for it", async () => {
    const { source, user } = renderWorkspace(onPhone());
    await user.click(redo());
    expect(redo()).toHaveAttribute("aria-disabled", "true");
    await user.unhover(redo());
    await user.hover(redo());
    expect(await screen.findByRole("tooltip")).toHaveTextContent(REDO_TIP);
    await user.click(redo());
    expect(source.ask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Ask" })).not.toHaveAttribute("aria-busy");
  });

  it("runs as any ask, with its Stop, and lands as a version of the design", async () => {
    const { source, publish, user } = renderWorkspace(onPhone());
    await user.click(redo());
    const started = redoRound("r", { seconds: null });
    act(() => publish(workspaceOf([FIRST, started], "a1")));
    expect(row("1.1")).toHaveTextContent("Look a1: Redo");
    await user.click(
      within(screen.getByRole("region", { name: "Running ask" })).getByRole("button", { name: "Stop" }),
    );
    expect(source.stop).toHaveBeenCalledWith("r");
    act(() => publish(workspaceOf([FIRST, redoRound("r")], "a1")));
    expect(versionsButton()).toHaveTextContent("1 version");
    expect(section("Round 1")).toBeVisible();
  });
});

describe("a redo's round", () => {
  it("is named by what it redid, and says so in its whole ask", async () => {
    const { user } = renderWorkspace(onPhone([FIRST, redoRound("r")], "r1"));
    expect(section("Round 1.1")).toHaveTextContent(/Round 1\.1: Look a1: Redo(?! · )/);
    await user.click(within(section("Round 1.1")).getByRole("button", { name: /^Round 1\.1:/ }));
    expect(screen.getByRole("dialog", { name: "The whole ask of Round 1.1" })).toHaveTextContent(
      /^RedoAnother take on Look a1/,
    );
  });

  it("is asked again as another redo of the same variant, and has no words to edit", async () => {
    const { source, user } = renderWorkspace(onPhone([FIRST, redoRound("r")], "r1"));
    await user.click(within(section("Round 1.1")).getByRole("button", { name: "Ask again" }));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalledExactlyOnceWith({ mode: "redo", from: "a1" }));
    expect(within(section("Round 1.1")).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});
