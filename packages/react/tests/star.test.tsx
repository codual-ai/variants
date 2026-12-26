import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeSource } from "./helpers/acme.js";
import { pickTreeOption, preview, renderWorkspace } from "./helpers/render.js";
import { items, roundFrom, row, workspaceOf } from "./helpers/rounds.js";

/** Round 1 (a1, a2), Round 1.1 and the 1.1.1 under it, and Round 2, with Round 2's on the phone. */
const ROUNDS = [
  roundFrom("a", "original", { variants: ["a1", "a2"], count: 2 }),
  roundFrom("b", "a1"),
  roundFrom("c", "original"),
  roundFrom("d", "b1"),
];
const rendered = (starred: readonly string[], current = "c1") =>
  renderWorkspace(fakeSource({ ...workspaceOf(ROUNDS, current), starred }));
const section = (round: string) => screen.getByRole("region", { name: round });
const barStar = (name: string) => within(preview()).getByRole("button", { name: `Star ${name}` });
const starredOnly = () => screen.getByRole("button", { name: /^Starred/ });
/** The phone shows it, and the next ask starts from it. */
const expectPhone = (name: string) => {
  expect(within(preview()).getByRole("heading", { level: 2 })).toHaveTextContent(name);
  expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent(`Explore from ${name}`);
};

describe("a star", () => {
  it("goes on and off above the phone, and leaves the phone and the ask's start alone", async () => {
    const { source, user } = rendered(["a2"], "a1");
    await user.click(barStar("Look a1"));
    expect(source.star.mock.lastCall).toEqual(["paywall", "a1", true]);
    expect(barStar("Look a1")).toHaveAttribute("aria-pressed", "true");
    expect(starredOnly()).toHaveTextContent("Starred (2)");
    await user.click(barStar("Look a1"));
    expect(source.star.mock.lastCall).toEqual(["paywall", "a1", false]);
    expect(starredOnly()).toHaveTextContent("Starred (1)");
    expect(source.pick).not.toHaveBeenCalled();
    expectPhone("Look a1");
  });

  it("isn't on your current screen, nor on the cards", async () => {
    const { user } = renderWorkspace(fakeSource({ ...workspaceOf(ROUNDS, "original"), starred: ["a1"] }));
    expect(screen.queryByRole("button", { name: /^Star / })).toBeNull();
    await user.click(within(row("1")).getByText("1"));
    const panel = screen.getByRole("complementary", { name: "Variants" });
    expect(within(panel).queryByRole("button", { name: /^Star / })).toBeNull();
    expect(barStar("Look a1")).toHaveAttribute("aria-pressed", "true");
  });

  it("goes back when it can't be saved, and says so", async () => {
    const { source, user } = rendered([]);
    source.star.mockResolvedValueOnce({ ok: false, reason: "Codual couldn't save it to disk." });
    await user.click(barStar("Look c1"));
    expect(barStar("Look c1")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Look c1 wasn’t starred. Codual couldn't save it to disk.",
    );
    await user.click(barStar("Look c1"));
    expect(barStar("Look c1")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Starred", () => {
  it("shows the starred rounds and cards, dims the rows they're nested in, and leaves the phone alone", async () => {
    const { source, user } = rendered(["a2", "d1"]);
    await user.click(starredOnly());
    expect(items()).toEqual([row("1"), row("1.1"), row("1.1.1")]);
    expect(row("1.1")).toHaveAttribute("aria-disabled", "true");
    expect(row("1")).toHaveAttribute("aria-selected", "true");
    const cards = within(section("Round 1")).getAllByRole("button", { name: /^Round 1, / });
    expect(cards.map((each) => each.getAttribute("aria-label"))).toEqual([
      "Round 1, Original",
      "Round 1, Look a2, 1 of 1",
    ]);
    await user.click(within(row("1.1")).getByText("1.1"));
    expect(source.pick).not.toHaveBeenCalled();
    expectPhone("Look c1");
    await user.click(within(row("1.1.1")).getByText("1.1.1"));
    expect(source.pick.mock.lastCall).toEqual(["paywall", "d1"]);
    await user.click(starredOnly());
    expect(items()).toHaveLength(5);
  });

  it("with Path only shows just the starred rounds on the path", async () => {
    const { user } = rendered(["a2", "c1"], "d1");
    await user.click(starredOnly());
    expect(items()).toEqual([row("1"), row("2")]);
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    expect(items()).toEqual([row("1")]);
  });

  it("says when nothing is starred, and is off again on another screen", async () => {
    const { user, publish } = rendered([]);
    await user.click(starredOnly());
    expect(screen.getByText("No starred designs yet. Press ☆ on one you like.")).toBeVisible();
    await user.click(barStar("Look c1"));
    expect(items()).toEqual([row("2")]);
    act(() => publish({ ...workspaceOf(ROUNDS), screen: "home" }));
    expect(starredOnly()).toHaveAttribute("aria-pressed", "false");
  });

  it("doesn't count a design that's gone", () => {
    renderWorkspace(fakeSource({ ...workspaceOf(ROUNDS), starred: ["a1", "gone"] }));
    expect(starredOnly()).toHaveTextContent("Starred (1)");
  });
});
