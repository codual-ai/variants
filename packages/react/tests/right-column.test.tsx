import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, pickTreeOption, renderWorkspace } from "./helpers/render.js";
import { contentOf, numbersShown, roundFrom, row, workspaceOf } from "./helpers/rounds.js";

/** Round 1 from your current screen; Round 1.1 from its Look a1; Round 1.1.1 from Round 1.1; Round 2. */
const FOUR_ROUNDS = [
  roundFrom("a", "original", { variants: ["a1", "a2"] }),
  roundFrom("b", "a1"),
  roundFrom("c", "original"),
  roundFrom("d", "b1"),
];
const fourRounds = () => workspaceOf(FOUR_ROUNDS);
const currentRow = () => screen.getByRole("treeitem", { name: "Your current screen" });
const section = (name: string) => screen.getByRole("region", { name });
const chevron = (number: string) => row(number).querySelector("[data-chevron]")!;

describe("the tree", () => {
  it("opens and closes a round with its chevron, and selects it with a click", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(chevron("1"));
    expect(row("1")).toHaveAttribute("aria-expanded", "false");
    expect(numbersShown()).toEqual(["1", "2"]);
    expect(section("Round 1.1.1")).toBeVisible();
    await user.click(chevron("1"));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "2"]);
    await user.click(contentOf("2")!);
    expect(row("2")).toHaveAttribute("aria-selected", "true");
    expect(section("Round 2")).toHaveTextContent("“Ask c”");
    expect(card("Look c1")).toBeVisible();
  });

  it("moves through the rows with the arrow keys, opens and closes them, and selects with Enter", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    row("1").focus();
    await user.keyboard("{ArrowLeft}");
    expect(row("1")).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(row("1.1")).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowLeft}");
    expect(row("1.1")).toHaveFocus();
    await user.keyboard("{End}{Enter}");
    expect(row("2")).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(currentRow()).toHaveFocus();
  });

  it("leaves the browser's own shortcuts alone, such as Alt and ← to go back", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    row("1").focus();
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(row("1")).toHaveAttribute("aria-expanded", "true");
  });

  it("is one Tab stop, on the selected row or your current screen while that is folded, and Tab leaves it", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    const bar = screen.getByRole("separator", { name: "Resize the tree" });
    expect(screen.getByRole("tree").parentElement).toHaveAttribute("tabindex", "-1");
    act(() => row("1").focus());
    await user.keyboard("{Tab}");
    expect(bar).toHaveFocus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(row("1.1.1")).toHaveFocus();
    await user.keyboard("{Home}{Tab}");
    expect(bar).toHaveFocus();
    await user.click(chevron("1"));
    act(() => bar.focus());
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(currentRow()).toHaveFocus();
  });

  it("with Collapse all keeps only the rounds above the phone's open, until a new round shows", async () => {
    const snapshot = fourRounds();
    const { publish, user } = renderWorkspace(
      fakeSource({ ...snapshot, tree: { ...snapshot.tree, current: "b1" } }),
    );
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(numbersShown()).toEqual(["1", "1.1", "2"]);
    act(() => publish(workspaceOf([...FOUR_ROUNDS, roundFrom("e", "b1", { variants: [], seconds: null })])));
    expect(row("1.1.2")).toHaveAttribute("aria-selected", "true");
  });

  it("says in the header that Path only is on, which its chip turns off, and its menu item describes", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    const options = screen.getByRole("button", { name: "Tree options" });
    await user.click(options);
    const item = screen.getByRole("menuitemcheckbox", { name: "Path only" });
    expect(item).not.toBeChecked();
    expect(item).toHaveAccessibleDescription("Shows only the rounds that led to what's on your phone.");
    await user.click(item);
    expect(numbersShown()).toEqual([]);
    expect(currentRow()).toHaveAttribute("tabindex", "0");
    await user.click(options);
    expect(screen.getByRole("menuitemcheckbox", { name: "Path only" })).toBeChecked();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Path only: turn off" }));
    expect(numbersShown()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Path only: turn off" })).not.toBeInTheDocument();
    expect(options).toHaveFocus();
  });
});

describe("the round section", () => {
  it("puts a card's variant on the phone, and marks it and its round", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(contentOf("2")!);
    await user.click(card("Look c1"));
    expect(card("Look c1")).toHaveAttribute("aria-pressed", "true");
    expect(within(section("Round 2")).getByText("On phone")).toHaveClass("border-foreground", "bg-card");
    expect(row("2")).toHaveAccessibleName(/ · on phone$/);
    expect(
      within(screen.getByRole("region", { name: "Preview" })).getByRole("img", { name: "Look c1" }),
    ).toBeVisible();
  });

  it("keeps Tab on the card whose version is on the phone", async () => {
    const version = roundFrom("v", "a2", { mode: "refine" });
    const { user } = renderWorkspace(fakeSource(workspaceOf([...FOUR_ROUNDS, version])));
    await user.click(contentOf("1")!);
    await user.click(screen.getByRole("button", { name: /^v2, / }));
    expect(card("Look a2")).toHaveAttribute("tabindex", "0");
    expect(card("Look a1")).toHaveAttribute("tabindex", "-1");
  });

  it("marks no card as the base, which the ask box names while another variant is on the phone", async () => {
    const snapshot = fourRounds();
    const { user } = renderWorkspace(fakeSource({ ...snapshot, tree: { ...snapshot.tree, current: "a1" } }));
    await user.click(card("Look a2"));
    const base = card("Look a1");
    expect(base).toHaveAccessibleName(/, continuing from this$/);
    expect(base.parentElement?.querySelector(".lucide-check")).toBeNull();
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent("Explore from Look a1");
  });

  it("shows a card's follow-ups in the tree, opening it and moving focus to the first", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await pickTreeOption(user, "menuitem", "Collapse all");
    await user.click(contentOf("1")!);
    await user.click(screen.getByRole("button", { name: "2 follow-ups to Look a1" }));
    expect(row("1.1")).toHaveFocus();
    expect(row("1")).toHaveAttribute("aria-selected", "true");
    await user.click(currentRow());
    expect(screen.queryByRole("button", { name: /follow-up/ })).not.toBeInTheDocument();
  });

  it("says when a round ended with no variants", () => {
    const stopped = roundFrom("e", "original", { variants: [], ended: "stopped" });
    renderWorkspace(fakeSource(workspaceOf([...FOUR_ROUNDS, stopped])));
    expect(section("Round 3")).toHaveTextContent("No variants");
    expect(contentOf("3")).toHaveTextContent(/No variants$/);
  });
});

/** Puts the second of three cards, 200px tall in a 100px section, in or out of its view as it scrolls. */
function shortSection() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const scrolled = this.closest("section")?.scrollTop ?? 0;
    const index = this.matches('[aria-label="Round variants"] > li')
      ? [...(this.parentElement?.children ?? [])].indexOf(this)
      : -1;
    const top = index < 0 ? 0 : index * 200 - scrolled;
    return new DOMRect(0, top, 100, index < 0 ? 300 : 200);
  });
}

describe("the section's scroll", () => {
  afterEach(() => vi.restoreAllMocks());

  it("brings the phone's card into view as the phone changes, leaving focus and the page alone", async () => {
    shortSection();
    const { user } = renderWorkspace(
      fakeSource(workspaceOf([roundFrom("a", "original", { variants: ["a1", "a2", "a3"] })])),
    );
    await user.click(card("Look a1"));
    expect(section("Round 1").scrollTop).toBe(0);
    const next = screen.getByRole("button", { name: "Next variant" });
    await user.click(next);
    await user.click(next);
    expect(section("Round 1").scrollTop).toBeGreaterThanOrEqual(300);
    expect(next).toHaveFocus();
    expect(document.documentElement.scrollTop).toBe(0);
    await user.click(contentOf("1")!);
    await user.click(currentRow());
    expect(section("Your current screen").scrollTop).toBe(0);
    await user.click(contentOf("1")!);
    expect(section("Round 1").scrollTop).toBeGreaterThanOrEqual(300);
  });
});

describe("stepping along the cards with the arrow keys", () => {
  it("puts the next card on the phone, and leaves the browser's own shortcuts alone", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(contentOf("1")!);
    await user.click(card("Look a1"));
    for (const modifier of ["Alt", "Control", "Meta"]) {
      await user.keyboard(`{${modifier}>}{ArrowRight}{/${modifier}}`);
      expect(card("Look a1")).toHaveFocus();
    }
    await user.keyboard("{ArrowRight}");
    expect(card("Look a2")).toHaveFocus();
    expect(card("Look a2")).toHaveAttribute("aria-pressed", "true");
  });

  it("reaches a card still being drafted without putting it on the phone", async () => {
    const snapshot = fourRounds();
    const variants = snapshot.tree.variants.map((each) =>
      each.id === "a2" ? { ...each, status: { state: "drafting" } as const } : each,
    );
    const { user } = renderWorkspace(fakeSource({ ...snapshot, tree: { ...snapshot.tree, variants } }));
    await user.click(contentOf("1")!);
    await user.click(card("Look a1"));
    await user.keyboard("{ArrowRight}");
    expect(card("Look a2")).toHaveFocus();
    expect(card("Look a1")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("another screen", () => {
  const onScreen = (id: string) => ({
    ...workspaceOf([
      roundFrom("a", "original"),
      ...Array.from({ length: 9 }, (_, n) => roundFrom(`${id}${n}-`, "a1")),
    ]),
    screen: id,
  });

  it("starts on the phone's round with Path only off and long groups short, keeping the bar", async () => {
    const first = onScreen("paywall");
    const { publish, user } = renderWorkspace(fakeSource(first));
    await user.click(screen.getByRole("treeitem", { name: "Show 4 older" }));
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    act(() => screen.getByRole("separator").focus());
    await user.keyboard("{Home}");
    const home = onScreen("home");
    act(() => publish({ ...home, tree: { ...home.tree, current: "a1" } }));
    expect(row("1")).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("button", { name: "Path only: turn off" })).not.toBeInTheDocument();
    expect(numbersShown()).toContain("Show 4 older");
    expect(screen.getByRole("separator")).toHaveAttribute("aria-valuenow", "20");
    // Back on the first screen, whose phone shows the current screen, the newest round is selected again.
    act(() => publish(first));
    expect(row("1.9")).toHaveAttribute("aria-selected", "true");
  });
});

describe("the bar between the tree and the round", () => {
  it("resizes the tree from the keyboard, within limits", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    const bar = screen.getByRole("separator", { name: "Resize the tree" });
    bar.focus();
    await user.keyboard("{Home}");
    expect(bar).toHaveAttribute("aria-valuenow", "20");
    await user.keyboard("{ArrowUp}");
    expect(bar).toHaveAttribute("aria-valuenow", "20");
    await user.keyboard("{ArrowDown}");
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(bar.previousElementSibling).toHaveStyle({ flexBasis: "25%" });
    await user.keyboard("{End}{ArrowDown}");
    expect(bar).toHaveAttribute("aria-valuenow", "80");
  });

  it("resizes the tree by dragging, and only while the bar is held", () => {
    renderWorkspace(fakeSource(fourRounds()));
    const bar = screen.getByRole("separator", { name: "Resize the tree" });
    const held = new Set<number>();
    bar.setPointerCapture = (id) => held.add(id);
    bar.hasPointerCapture = (id) => held.has(id);
    bar.parentElement!.getBoundingClientRect = () => new DOMRect(0, 100, 400, 1000);
    const move = (clientY: number) => fireEvent.pointerMove(bar, { pointerId: 1, clientY });
    move(400);
    expect(bar.previousElementSibling).toHaveClass("flex-1");
    fireEvent.pointerDown(bar, { pointerId: 1 });
    move(400);
    expect(bar).toHaveAttribute("aria-valuenow", "30");
    expect(bar.previousElementSibling).toHaveStyle({ flexBasis: "30%" });
    move(110);
    expect(bar).toHaveAttribute("aria-valuenow", "20");
  });

  it("leaves the round the height it needs until it is moved", () => {
    renderWorkspace(fakeSource(fourRounds()));
    const bar = screen.getByRole("separator", { name: "Resize the tree" });
    expect(bar.previousElementSibling).toHaveClass("flex-1");
    expect(bar.nextElementSibling).not.toHaveClass("flex-1");
    // With no layout to measure, it stands at its limit already.
    fireEvent.keyDown(bar, { key: "ArrowDown" });
    expect(bar.previousElementSibling).toHaveClass("flex-1");
  });
});

describe("before the first ask", () => {
  it("shows only where variants will appear", () => {
    renderWorkspace(fakeSource({ ...acmeSnapshot(), asks: [] }));
    const column = screen.getByRole("complementary", { name: "Variants" });
    expect(column).toHaveTextContent("No variants yet");
    expect(within(column).queryByRole("tree")).not.toBeInTheDocument();
    expect(within(column).queryByRole("button", { name: "Tree options" })).not.toBeInTheDocument();
  });
});
