import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";
import { contentOf, roundFrom, row, workspaceOf } from "./helpers/rounds.js";

/** Round 1 from your current screen; Round 1.1 from its Look a1. */
const ROUNDS = [roundFrom("a", "original", { variants: ["a1", "a2"], count: 2 }), roundFrom("b", "a1")];
const section = (round: string) => screen.getByRole("region", { name: round });
const cardsOf = (round: string) =>
  within(within(section(round)).getByRole("list", { name: "Round variants" })).getAllByRole("button");
const original = (round: string) =>
  within(section(round)).getByRole("button", { name: new RegExp(`^${round}, Original`) });
const onPhone = () => within(preview()).getByRole("heading", { level: 2 });

describe("a round's original", () => {
  it("comes first, without a place among the variants, and isn't counted as one", async () => {
    const { user } = renderWorkspace(fakeSource(workspaceOf(ROUNDS, "a1")));
    await user.click(contentOf("1")!);
    expect(cardsOf("Round 1").map((each) => each.getAttribute("aria-label"))).toEqual([
      "Round 1, Original",
      "Round 1, Look a1, 1 of 2",
      "Round 1, Look a2, 2 of 2",
    ]);
    expect(section("Round 1")).toHaveTextContent("2 variants");
  });

  it("is the design the round grew from, which it puts on the phone while the round stays selected", async () => {
    const { source, user } = renderWorkspace(fakeSource(workspaceOf(ROUNDS, "b1")));
    await user.click(original("Round 1.1"));
    expect(source.pick.mock.lastCall).toEqual(["paywall", "a1"]);
    expect(onPhone()).toHaveTextContent("Look a1");
    expect(row("1.1")).toHaveAttribute("aria-selected", "true");
    expect(original("Round 1.1")).toHaveAttribute("aria-pressed", "true");
    await user.click(card("Look b1"));
    expect(onPhone()).toHaveTextContent("Look b1");
    expect(row("1.1")).toHaveAttribute("aria-selected", "true");
  });

  it("is reached with ← from the first variant, keeping the round, and offers no Save as branch", async () => {
    const { user } = renderWorkspace(fakeSource(workspaceOf(ROUNDS, "a1")));
    card("Look a1").focus();
    await user.keyboard("{ArrowLeft}");
    expect(original("Round 1")).toHaveFocus();
    expect(onPhone()).toHaveTextContent("Your current screen");
    expect(row("1")).toHaveAttribute("aria-selected", "true");
    expect(within(preview()).queryByRole("button", { name: "Save as branch" })).toBeNull();
  });

  it("is the nearest kept design up the path once the one the round grew from is archived", async () => {
    const { user } = renderWorkspace(fakeSource({ ...workspaceOf(ROUNDS, "b1"), archived: ["a"] }));
    await user.click(original("Round 1.1"));
    expect(onPhone()).toHaveTextContent("Your current screen");
    expect(row("1.1")).toHaveAttribute("aria-selected", "true");
  });

  it("still shows while Starred shows only some of the round's cards", async () => {
    const { user } = renderWorkspace(fakeSource({ ...workspaceOf(ROUNDS, "a1"), starred: ["a2"] }));
    await user.click(screen.getByRole("button", { name: /^Starred/ }));
    expect(cardsOf("Round 1").map((each) => each.getAttribute("aria-label"))).toEqual([
      "Round 1, Original",
      "Round 1, Look a2, 1 of 1",
    ]);
  });
});
