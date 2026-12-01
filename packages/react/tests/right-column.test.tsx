import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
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
const fourRounds = () => workspaceOf(FOUR_ROUNDS, "d1");
// `auto-fill`, not `auto-fit`, which would stretch one or two cards across the column.
const SMALL = "grid-cols-[repeat(auto-fill,minmax(min(120px,100%),1fr))]";
const LARGE = "grid-cols-[repeat(auto-fill,minmax(min(168px,100%),1fr))]";
const STYLES = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
const onPhone = () => within(screen.getByRole("region", { name: "Preview" }));
const currentRow = () => screen.getByRole("treeitem", { name: "Your current screen" });
const section = (name: string) => screen.getByRole("region", { name });
const cardList = () => screen.getByRole("list", { name: "Round variants" });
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
    expect(section("Round 2")).toHaveTextContent("Round 2: Ask c");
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

  it("with Collapse all keeps only the rounds above the selected one open", async () => {
    const { user } = renderWorkspace(fakeSource(workspaceOf(FOUR_ROUNDS, "b1")));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "2"]);
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(numbersShown()).toEqual(["1", "1.1", "2"]);
  });

  it("opens and scrolls to a new round, leaving the phone and the selected round alone", async () => {
    const { publish, user } = renderWorkspace(fakeSource(workspaceOf(FOUR_ROUNDS, "c1")));
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(numbersShown()).toEqual(["1", "2"]);
    act(() => publish(workspaceOf([...FOUR_ROUNDS, roundFrom("e", "b1")], "c1")));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2", "2"]);
    expect(row("2")).toHaveAttribute("aria-selected", "true");
    expect(onPhone().getByRole("img", { name: "Look c1" })).toBeVisible();
  });

  it("says in the header that Path only is on, which its chip turns off, and its menu item describes", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    const options = screen.getByRole("button", { name: "Tree options" });
    await user.click(options);
    const item = screen.getByRole("menuitemcheckbox", { name: "Path only" });
    expect(item).not.toBeChecked();
    expect(item).toHaveAccessibleDescription("Shows only the rounds that led to what's on your phone.");
    await user.click(item);
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1"]);
    await user.click(options);
    expect(screen.getByRole("menuitemcheckbox", { name: "Path only" })).toBeChecked();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Path only: turn off" }));
    expect(numbersShown()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Path only: turn off" })).not.toBeInTheDocument();
    expect(options).toHaveFocus();
  });
});

describe("the selected round and the phone", () => {
  it.each(["a click", "{Enter}", " "])("selecting a round with %j shows its first variant", async (key) => {
    const { source, user } = renderWorkspace(fakeSource(fourRounds()));
    if (key === "a click") await user.click(contentOf("2")!);
    else {
      act(() => row("2").focus());
      await user.keyboard(key);
    }
    expect(row("2")).toHaveAttribute("aria-selected", "true");
    expect(onPhone().getByRole("img", { name: "Look c1" })).toBeVisible();
    // The base is as it was, and nothing starts.
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent("Explore from Look d1");
    for (const action of [source.pick, source.ask, source.use, source.retryPreview, source.open])
      expect(action).not.toHaveBeenCalled();
  });

  it("selecting a round puts back the variant last shown from it, a version included", async () => {
    const version = roundFrom("v", "a2", { mode: "refine" });
    const { user } = renderWorkspace(fakeSource(workspaceOf([...FOUR_ROUNDS, version], "d1")));
    await user.click(contentOf("1")!);
    await user.click(card("Look a2"));
    await user.click(contentOf("2")!);
    await user.click(contentOf("1")!);
    expect(onPhone().getByRole("img", { name: "Look a2" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^v2, / }));
    await user.click(currentRow());
    expect(onPhone().getByRole("img", { name: "Your current screen" })).toBeVisible();
    await user.click(contentOf("1")!);
    expect(onPhone().getByRole("img", { name: "Look v1" })).toBeVisible();
  });

  it("selecting a round passes over a variant with no picture", async () => {
    const snapshot = fourRounds();
    const undrawn = {
      ...snapshot.details.a1!,
      screens: {},
      preview: { phase: "failed", reason: "" } as const,
    };
    const { user } = renderWorkspace(
      fakeSource({ ...snapshot, details: { ...snapshot.details, a1: undrawn } }),
    );
    await user.click(contentOf("1")!);
    expect(onPhone().getByRole("img", { name: "Look a2" })).toBeVisible();
  });

  it("follows the phone when it changes another way, and the arrow keys and chevron leave it alone", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    row("1.1.1").focus();
    await user.keyboard("{ArrowUp}{ArrowUp}{Home}{End}");
    await user.click(chevron("1"));
    expect(onPhone().getByRole("img", { name: "Look d1" })).toBeVisible();
    expect(section("Round 1.1.1")).toBeVisible();
    await user.click(contentOf("1")!);
    await user.keyboard("]");
    expect(onPhone().getByRole("img", { name: "Look a2" })).toBeVisible();
    expect(section("Round 1")).toBeVisible();
  });

  it("follows the phone when another window continues from a different round", () => {
    const { publish } = renderWorkspace(fakeSource(fourRounds()));
    act(() => publish(workspaceOf(FOUR_ROUNDS, "c1")));
    expect(section("Round 2")).toBeVisible();
    expect(row("2")).toHaveAttribute("aria-selected", "true");
  });

  describe("with nothing to show yet", () => {
    const running = (variants: readonly string[]) =>
      workspaceOf(
        [...FOUR_ROUNDS, roundFrom("e", "original", { seconds: null, variants: [...variants] })],
        "a1",
      );

    it("keeps the phone as it is, then shows its first variant once drawn while it is still selected", async () => {
      const { publish, user } = renderWorkspace(fakeSource(running([])));
      await user.click(contentOf("3")!);
      expect(section("Round 3")).toBeVisible();
      expect(onPhone().getByRole("img", { name: "Look a1" })).toBeVisible();
      act(() => publish(running(["e1"])));
      expect(onPhone().getByRole("img", { name: "Look e1" })).toBeVisible();
      expect(row("3")).toHaveAttribute("aria-selected", "true");
    });

    it.each([
      ["the phone's own round is selected again", (user: UserEvent) => user.click(contentOf("1")!)],
      ["the phone steps within its round, and back", (user: UserEvent) => user.keyboard("][[")],
    ])("no longer shows it once %s", async (_, leave) => {
      const { publish, user } = renderWorkspace(fakeSource(running([])));
      await user.click(contentOf("3")!);
      await leave(user);
      expect(section("Round 1")).toBeVisible();
      act(() => publish(running(["e1"])));
      expect(onPhone().getByRole("img", { name: "Look a1" })).toBeVisible();
      expect(section("Round 1")).toBeVisible();
    });
  });
});

describe("the round section", () => {
  it("puts a card's variant on the phone, and marks it and its round", async () => {
    const { user } = renderWorkspace(fakeSource(fourRounds()));
    await user.click(contentOf("1")!);
    await user.click(card("Look a2"));
    expect(card("Look a2")).toHaveAttribute("aria-pressed", "true");
    expect(within(section("Round 1")).getAllByRole("img", { name: "On phone" })).toHaveLength(1);
    expect(row("1")).toHaveAccessibleName(/ · on phone$/);
    expect(onPhone().getByRole("img", { name: "Look a2" })).toBeVisible();
  });

  it("keeps Tab on the card whose version is on the phone", async () => {
    const version = roundFrom("v", "a2", { mode: "refine" });
    const { user } = renderWorkspace(fakeSource(workspaceOf([...FOUR_ROUNDS, version])));
    await user.click(contentOf("1")!);
    await user.click(card("Look a2"));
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

  it("says after the title how many variants it shows, muted and never cut, and nothing under the cards", async () => {
    const version = roundFrom("v", "a2", { mode: "refine" });
    const { user } = renderWorkspace(fakeSource(workspaceOf([...FOUR_ROUNDS, version], "a1")));
    const title = () => within(section("Round 1")).getByRole("heading");
    expect(title()).toHaveTextContent("Round 1: Ask a · 2 variants");
    expect(within(title()).getByText("· 2 variants")).toHaveClass("text-muted-foreground", "shrink-0");
    expect(within(title()).getByTitle("Ask a")).toHaveClass("truncate");
    expect(section("Round 1")).not.toHaveTextContent(/follow-up|version/);
    await user.click(contentOf("2")!);
    expect(within(section("Round 2")).getByRole("heading")).toHaveTextContent(/ · 1 variant$/);
    await user.click(currentRow());
    expect(section("Your current screen")).not.toHaveTextContent(/\d variant/);
  });

  it("says a running round's progress in place of the count", () => {
    renderWorkspace(fakeSource(workspaceOf([roundFrom("a", "original", { seconds: null, count: 3 })], "a1")));
    expect(section("Round 1")).toHaveTextContent("1 of 3 ready");
    expect(section("Round 1")).not.toHaveTextContent(/\d variant/);
  });

  it("says when a round ended with no variants", async () => {
    const stopped = roundFrom("e", "original", { variants: [], ended: "stopped" });
    const { user } = renderWorkspace(fakeSource(workspaceOf([...FOUR_ROUNDS, stopped])));
    await user.click(contentOf("3")!);
    expect(section("Round 3")).toHaveTextContent("No variants");
    expect(section("Round 3")).not.toHaveTextContent(/\d variant/);
    expect(contentOf("3")).toHaveTextContent(/No variants$/);
  });
});

/** Puts the second of three cards, 200px tall in a 300px list, in or out of its view as it scrolls. */
function shortSection() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const scrolled = this.parentElement?.scrollTop ?? 0;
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
    expect(cardList().scrollTop).toBe(0);
    const next = screen.getByRole("button", { name: "Next variant" });
    await user.click(next);
    await user.click(next);
    expect(cardList().scrollTop).toBeGreaterThanOrEqual(300);
    expect(next).toHaveFocus();
    expect(document.documentElement.scrollTop).toBe(0);
    await user.click(contentOf("1")!);
    await user.click(currentRow());
    expect(cardList().scrollTop).toBe(0);
    await user.click(contentOf("1")!);
    expect(cardList().scrollTop).toBeGreaterThanOrEqual(300);
  });
});

describe("a round's cards", () => {
  afterEach(() => vi.restoreAllMocks());

  const IDS = ["a1", "a2", "a3", "a4", "a5"];
  const five = () => workspaceOf([roundFrom("a", "original", { variants: IDS })], "a1");

  it("go as many to a row as the column fits, each row's cards as tall as the tallest, and scroll down inside the section", () => {
    renderWorkspace(fakeSource(five()));
    expect(cardList()).toHaveClass("variants-scroll", SMALL, "min-h-0");
    for (const item of cardList().children) expect(item.firstElementChild).toHaveClass("h-full");
  });

  it("scroll with a scrollbar that shows even where the system hides them", () => {
    const utility = /@utility variants-scroll \{[\s\S]*?\n\}/.exec(STYLES)?.[0];
    expect(utility).toContain("overflow: hidden auto;");
    expect(utility).toContain("&::-webkit-scrollbar-thumb");
    // Set where the styles above work, these would turn them off.
    expect(utility?.split("@supports")[0]).not.toContain("scrollbar-color");
  });

  it("leave the tree near half the column until the bar is moved", () => {
    renderWorkspace(fakeSource(five()));
    const bar = screen.getByRole("separator", { name: "Resize the tree" });
    expect(bar.previousElementSibling).toHaveClass("min-h-[44%]");
    fireEvent.keyDown(bar, { key: "Home" });
    expect(bar.previousElementSibling).not.toHaveClass("min-h-[44%]");
  });

  it("keep a person's own scrolling until the phone changes", async () => {
    shortSection();
    const { publish, user } = renderWorkspace(fakeSource(five()));
    await user.click(card("Look a1"));
    cardList().scrollTop = 500;
    act(() => publish(five()));
    expect(cardList().scrollTop).toBe(500);
    await user.keyboard("{ArrowRight}");
    expect(cardList().scrollTop).toBeLessThan(250);
  });
});

describe("expanding a round", () => {
  afterEach(() => vi.restoreAllMocks());

  const rounds = () => workspaceOf([...FOUR_ROUNDS, roundFrom("e", "original", { seconds: null })], "a1");
  const expand = () => screen.getByRole("button", { name: "Expand variants" });
  const showRounds = () => screen.getByRole("button", { name: "Show rounds" });
  const isTreeShown = () => screen.queryByRole("tree") !== null;
  const bar = () => screen.queryByRole("separator");

  it("takes the whole column, keeping the header, and gives the tree back as it was with focus on the button", async () => {
    const { user } = renderWorkspace(fakeSource(rounds()));
    act(() => bar()!.focus());
    await user.keyboard("{Home}");
    await user.click(chevron("1.1"));
    const before = numbersShown();
    const scroller = screen.getByRole("tree").parentElement!;
    scroller.scrollTop = 30;
    expect(expand()).toHaveAttribute("aria-expanded", "false");
    await user.click(expand());
    expect(isTreeShown()).toBe(false);
    expect(bar()).toBeNull();
    expect(screen.getByRole("heading", { name: /^Variants/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Tree options" })).toBeVisible();
    expect(showRounds()).toHaveAttribute("aria-expanded", "true");
    expect(showRounds()).toHaveFocus();
    expect(section("Round 1")).toHaveTextContent("Round 1: Ask a · 2 variants");
    await user.keyboard("{Enter}");
    expect(expand()).toHaveFocus();
    expect(numbersShown()).toEqual(before);
    expect(bar()).toHaveAttribute("aria-valuenow", "20");
    expect(scroller.scrollTop).toBe(30);
    expect(scroller).toContainElement(screen.getByRole("tree"));
  });

  it("names the button in a tooltip", async () => {
    const { user } = renderWorkspace(fakeSource(rounds()));
    await user.hover(expand());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Expand variants");
  });

  it("can be clicked through a card's tooltip, which opens over it", async () => {
    const { user } = renderWorkspace(fakeSource(rounds()));
    await user.hover(card("Look a2"));
    await screen.findByRole("tooltip");
    const note = document.querySelector("[data-variants-note]");
    expect(note?.parentElement).toHaveAttribute("data-radix-popper-content-wrapper");
    expect(STYLES).toMatch(
      /\[data-radix-popper-content-wrapper\]:has\(> \[data-variants-note\]\) \{\s*pointer-events: none/,
    );
  });

  it("shows its cards larger, with a failed one saying so beside Try again", async () => {
    const snapshot = rounds();
    const failed = {
      ...snapshot.details.a2!,
      screens: {},
      preview: { phase: "failed", reason: "" } as const,
    };
    const { user } = renderWorkspace(
      fakeSource({ ...snapshot, details: { ...snapshot.details, a2: failed } }),
    );
    expect(cardList()).toHaveClass(SMALL);
    expect(card("Look a2")).not.toHaveTextContent("No preview");
    await user.click(expand());
    expect(cardList()).toHaveClass(LARGE);
    expect(cardList()).not.toHaveClass(SMALL);
    expect(card("Look a1").querySelector("[style]")).toHaveStyle({
      "--phone-h": "calc((100cqw - 12px) * 844 / 390)",
    });
    expect(card("Look a2")).toHaveTextContent("No preview");
    expect(screen.getByRole("button", { name: "Try again: Look a2" })).toBeVisible();
  });

  it("stays expanded as a card goes on the phone, with the arrow keys too, and starts nothing", async () => {
    const { source, user } = renderWorkspace(fakeSource(rounds()));
    await user.click(expand());
    await user.click(card("Look a2"));
    expect(onPhone().getByRole("img", { name: "Look a2" })).toBeVisible();
    await user.keyboard("{ArrowLeft}");
    expect(onPhone().getByRole("img", { name: "Look a1" })).toBeVisible();
    expect(within(section("Round 1")).getAllByRole("img", { name: "On phone" })).toHaveLength(1);
    expect(isTreeShown()).toBe(false);
    for (const action of [source.pick, source.ask, source.use, source.retryPreview, source.open])
      expect(action).not.toHaveBeenCalled();
  });

  it("brings the phone's card into view as it expands, scrolling only the cards, so the button stays", async () => {
    const { user } = renderWorkspace(fakeSource(workspaceOf(FOUR_ROUNDS, "a2")));
    shortSection();
    await user.click(expand());
    expect(cardList().scrollTop).toBeGreaterThan(0);
  });

  it("follows the phone to another round, and to your current screen, still expanded", async () => {
    const { publish, user } = renderWorkspace(fakeSource(rounds()));
    await user.click(expand());
    act(() => publish(workspaceOf(FOUR_ROUNDS, "c1")));
    expect(section("Round 2")).toBeVisible();
    expect(isTreeShown()).toBe(false);
    act(() => publish(workspaceOf(FOUR_ROUNDS)));
    expect(section("Your current screen")).toBeVisible();
    await user.click(showRounds());
    expect(currentRow()).toHaveAttribute("aria-selected", "true");
  });

  it("keeps up with its round as variants arrive", async () => {
    const running = (ids: string[]) =>
      workspaceOf([roundFrom("a", "original", { seconds: null, count: 3, variants: ids })], "a1");
    const { publish, user } = renderWorkspace(fakeSource(running(["a1"])));
    await user.click(expand());
    act(() => publish(running(["a1", "a2"])));
    expect(section("Round 1")).toHaveTextContent("2 of 3 ready");
    expect(within(section("Round 1")).getByRole("button", { name: /Look a2/ })).toBeVisible();
    expect(isTreeShown()).toBe(false);
  });

  it.each([["menuitemcheckbox", "Path only"] as const, ["menuitem", "Collapse all"] as const])(
    "ends with the tree's %s %s",
    async (role, name) => {
      const { user } = renderWorkspace(fakeSource(rounds()));
      await user.click(expand());
      await pickTreeOption(user, role, name);
      expect(isTreeShown()).toBe(true);
    },
  );

  it("ends on another screen", async () => {
    const { publish, user } = renderWorkspace(fakeSource(rounds()));
    await user.click(expand());
    act(() => publish({ ...rounds(), screen: "home" }));
    expect(isTreeShown()).toBe(true);
  });

  it("is offered once a variant has a picture, and not for your current screen", async () => {
    const snapshot = workspaceOf([roundFrom("c", "original"), roundFrom("e", "original")], "c1");
    const undrawn = { ...snapshot.details.e1!, screens: {} };
    const { publish, user } = renderWorkspace(
      fakeSource({ ...snapshot, details: { ...snapshot.details, e1: undrawn } }),
    );
    await user.click(contentOf("2")!);
    expect(section("Round 2")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Expand variants" })).not.toBeInTheDocument();
    act(() => publish(snapshot));
    expect(expand()).toBeVisible();
    await user.click(currentRow());
    expect(screen.queryByRole("button", { name: "Expand variants" })).not.toBeInTheDocument();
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
    act(() => publish(first));
    expect(currentRow()).toHaveAttribute("aria-selected", "true");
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
