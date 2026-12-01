import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { card, pickTreeOption, renderWorkspace } from "./helpers/render.js";

const roundFrom = (id: string, from: string, variants: readonly string[]): Ask => ({
  ...acmeSnapshot().asks[0]!,
  id,
  from,
  text: id,
  quickAsk: null,
  variants: [...variants],
});

/** Round 1 from Current; Round 1.1 from Dark premium; Round 2 from Current; Round 1.1.1 from Gold, in Round 1.1. */
function fourRounds(): VariantsSnapshot {
  const snapshot = acmeSnapshot();
  const added = { gold: "dark", night: "dark", coral: "original", deep: "gold" } as const;
  const names = { gold: "Gold", night: "Night", coral: "Coral", deep: "Deep" } as const;
  return {
    ...snapshot,
    tree: {
      ...snapshot.tree,
      variants: [
        ...snapshot.tree.variants,
        ...Object.entries(added).map(([id, parent]) => variant(id, parent)),
      ],
    },
    details: {
      ...snapshot.details,
      ...Object.fromEntries(
        Object.entries(names).map(([id, name]) => [id, { ...snapshot.details.dark!, name }]),
      ),
    },
    asks: [
      ...snapshot.asks,
      roundFrom("r2", "dark", ["gold", "night"]),
      roundFrom("r3", "original", ["coral"]),
      roundFrom("r4", "gold", ["deep"]),
    ],
  };
}

const tree = () => screen.getByRole("tree", { name: "Rounds" });
const row = (name: RegExp | string) => within(tree()).getByRole("treeitem", { name });
const rows = () =>
  within(tree())
    .getAllByRole("treeitem")
    .map((item) => `${item.getAttribute("aria-level")} ${item.getAttribute("aria-label")?.split(" · ")[0]}`);
const chevron = (name: RegExp) => row(name).querySelector<HTMLElement>("[data-chevron]")!;
const section = (name: string) => screen.getByRole("region", { name });

describe("the right column", () => {
  it("nests each round under the round it grew from, in the order they were asked", () => {
    renderWorkspace(fakeSource(fourRounds()));
    expect(rows()).toEqual([
      "1 Your current screen",
      "1 Round 1",
      "2 Round 1.1",
      "3 Round 1.1.1",
      "1 Round 2",
    ]);
    expect(row(/^Round 1\.1 · /)).toHaveTextContent("from Dark premium");
    expect(row(/^Round 1 · /)).toHaveTextContent("Dark premium, Warm minimal");
    expect(row(/^Round 2 · /)).not.toHaveAttribute("aria-expanded");
  });

  it("opens and closes the rounds grown from a round with its chevron, and selects it with a click", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(chevron(/^Round 1 · /));
    expect(row(/^Round 1 · /)).toHaveAttribute("aria-expanded", "false");
    expect(rows()).toEqual(["1 Your current screen", "1 Round 1", "1 Round 2"]);
    expect(section("Round 1.1.1")).toBeVisible();
    await user.click(chevron(/^Round 1 · /));
    expect(rows()).toHaveLength(5);
    await user.click(row(/^Round 2 · /));
    expect(row(/^Round 2 · /)).toHaveAttribute("aria-selected", "true");
    expect(section("Round 2")).toHaveTextContent("“r3”");
    expect(card("Coral")).toBeVisible();
  });

  it("puts a card's variant on the phone, and marks it and its round", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(row(/^Round 2 · /));
    await user.click(card("Coral"));
    expect(card("Coral")).toHaveAttribute("aria-pressed", "true");
    expect(section("Round 2")).toHaveTextContent("On phone");
    expect(row(/^Round 2 · /)).toHaveAccessibleName(/ · on phone$/);
    expect(
      within(screen.getByRole("region", { name: "Preview" })).getByRole("img", { name: "Coral" }),
    ).toBeVisible();
  });

  it("shows only the path to the phone with Path only, and folds the rest with Collapse all", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(row(/^Round 1\.1 · /));
    await user.click(card("Gold"));
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    expect(rows()).toEqual(["1 Your current screen", "1 Round 1", "2 Round 1.1"]);
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(rows()).toEqual(["1 Your current screen", "1 Round 1", "2 Round 1.1", "1 Round 2"]);
    expect(row(/^Round 1\.1 · /)).toHaveAttribute("aria-expanded", "false");
  });

  it("says in the header that Path only is on, which its chip turns off, and its menu item describes", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    const options = screen.getByRole("button", { name: "Tree options" });
    await user.click(options);
    const item = screen.getByRole("menuitemcheckbox", { name: "Path only" });
    expect(item).not.toBeChecked();
    expect(item).toHaveAccessibleDescription("Shows only the rounds that led to what's on your phone.");
    await user.click(item);
    expect(rows()).toEqual(["1 Your current screen"]);
    await user.click(options);
    expect(screen.getByRole("menuitemcheckbox", { name: "Path only" })).toBeChecked();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Path only: turn off" }));
    expect(rows()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "Path only: turn off" })).not.toBeInTheDocument();
    expect(options).toHaveFocus();
  });

  it("marks no card as the base, which the ask box names while another variant is on the phone", async () => {
    const snapshot = fourRounds();
    const { user } = renderWorkspace(
      fakeSource({ ...snapshot, tree: { ...snapshot.tree, current: "dark" } }),
    );
    await user.click(card("Warm minimal"));
    const base = card("Dark premium");
    expect(base).toHaveAccessibleName(/, continuing from this$/);
    expect(base.parentElement?.querySelector(".lucide-check")).toBeNull();
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent(
      "Explore from Dark premium",
    );
  });

  it("opens the rounds grown from a card from its link, and selects one from the list under the cards", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await pickTreeOption(user, "menuitem", "Collapse all");
    await user.click(row(/^Round 1 · /));
    expect(section("Round 1")).toHaveTextContent("Grew from Round 1");
    await user.click(screen.getByRole("button", { name: "2 rounds grew from it" }));
    expect(row(/^Round 1\.1 · /)).toBeVisible();
    await user.click(
      within(section("Round 1")).getByRole("button", { name: /^Round 1\.1 · “r2” · from Dark premium/ }),
    );
    expect(section("Round 1.1")).toBeVisible();
    expect(screen.getByRole("button", { name: "1 round grew from it" })).toBeVisible();
  });

  it("moves focus to the round picked under the cards, so it isn't lost", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(row(/^Round 1 · /));
    within(section("Round 1"))
      .getByRole("button", { name: /^Round 1\.1 · / })
      .focus();
    await user.keyboard("{Enter}");
    expect(row(/^Round 1\.1 · /)).toHaveFocus();
  });

  it("shows a new round in the tree even after Collapse all folded the round it grew from", async () => {
    const { publish, user } = renderWorkspace(fakeSource(fourRounds()));
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(rows()).toEqual(["1 Your current screen", "1 Round 1", "1 Round 2"]);
    const snapshot = fourRounds();
    act(() => publish({ ...snapshot, asks: [...snapshot.asks, roundFrom("r5", "minimal", [])] }));
    expect(row(/^Round 1\.2 · /)).toHaveAttribute("aria-selected", "true");
  });

  it("moves through the rows with the arrow keys, opens and closes them, and selects with Enter", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    row(/^Round 1 · /).focus();
    await user.keyboard("{ArrowLeft}");
    expect(row(/^Round 1 · /)).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{ArrowRight}");
    expect(row(/^Round 1\.1 · /)).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowLeft}");
    expect(row(/^Round 1\.1 · /)).toHaveFocus();
    await user.keyboard("{End}{Enter}");
    expect(row(/^Round 2 · /)).toHaveAttribute("aria-selected", "true");
    expect(row(/^Round 2 · /)).toHaveAttribute("tabindex", "0");
    await user.keyboard("{Home}");
    expect(row("Your current screen")).toHaveFocus();
  });

  it("resizes the tree from the bar between it and the round, by keyboard", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    const bar = screen.getByRole("separator", { name: "Resize the tree" });
    bar.focus();
    await user.keyboard("{ArrowUp}");
    expect(bar).toHaveAttribute("aria-valuenow", "41");
    await user.keyboard("{Home}");
    expect(bar).toHaveAttribute("aria-valuenow", "15");
  });

  it("shows only where variants will appear before the first ask", () => {
    renderWorkspace(fakeSource({ ...acmeSnapshot(), asks: [] }));
    const column = screen.getByRole("complementary", { name: "Variants" });
    expect(column).toHaveTextContent("No variants yet");
    expect(within(column).queryByRole("tree")).not.toBeInTheDocument();
    expect(within(column).queryByRole("button", { name: "Tree options" })).not.toBeInTheDocument();
  });
});
