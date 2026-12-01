import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { askedAt } from "../src/asked-at.js";
import { withoutSkipped } from "../src/shown-asks.js";
import { buildOutline } from "../src/tree/outline.js";
import { versionsOf } from "../src/tree/versions.js";
import type { VariantsSnapshot } from "../src/types.js";
import { fakeSource, variant } from "./helpers/acme.js";
import { card, pickTreeOption, renderWorkspace } from "./helpers/render.js";
import {
  contentOf,
  INTERLEAVED,
  items,
  NUMBERS,
  numbersShown,
  roundFrom,
  row,
  tree,
  workspaceOf,
} from "./helpers/rounds.js";

const numbersOf = ({ asks, tree }: VariantsSnapshot) =>
  Object.fromEntries(withoutSkipped(asks, tree).map((ask) => [ask.id, ask.place?.number ?? null]));

describe("round numbers", () => {
  it("number each group in the order asked, with everything past 1.1 in one list", () => {
    expect(numbersOf(workspaceOf(INTERLEAVED))).toEqual(NUMBERS);
  });

  it("never change as rounds are added", () => {
    INTERLEAVED.forEach((_, index) => {
      const soFar = INTERLEAVED.slice(0, index + 1);
      const expected = Object.fromEntries(soFar.map(({ id }) => [id, NUMBERS[id as keyof typeof NUMBERS]]));
      expect(numbersOf(workspaceOf(soFar))).toEqual(expected);
    });
  });

  it("never change when an earlier round's variants fail or its ask is stopped with none", () => {
    const snapshot = workspaceOf(INTERLEAVED);
    const variants = snapshot.tree.variants.map((each) =>
      ["a1", "g1"].includes(each.id)
        ? { ...each, status: { state: "failed", reason: "Broken" } as const }
        : each,
    );
    const asks = INTERLEAVED.map((ask) =>
      ask.id === "d" ? { ...ask, variants: [], ended: "stopped" as const } : ask,
    );
    expect(numbersOf({ ...snapshot, asks, tree: { ...snapshot.tree, variants } })).toEqual(NUMBERS);
  });

  it("keep a round whose parent is gone from the asks, numbered as if from your current screen", () => {
    const numbers = numbersOf(workspaceOf(INTERLEAVED.filter((ask) => ask.id !== "g")));
    expect(numbers).toMatchObject({ f: "1.1.1", i: "1.1.2", j: "3" });
  });

  it("number a round grown from a version under its design's round, give a version none, and number a Refine of your current screen", () => {
    const asks = [
      roundFrom("a", "original"),
      roundFrom("v", "a1", { mode: "refine" }),
      roundFrom("b", "v1"),
      roundFrom("r", "original", { mode: "refine" }),
    ];
    const snapshot = workspaceOf(asks);
    expect(numbersOf(snapshot)).toEqual({ a: "1", v: null, b: "1.1", r: "2" });
    const outline = buildOutline(withoutSkipped(asks, snapshot.tree), versionsOf("original", asks));
    expect(outline.roundOf.get("v1")).toBe("a");
  });
});

const details = () => screen.getByRole("complementary", { name: "Details" });

describe("the numbered tree", () => {
  it("lists the third level flat, with levels and places for screen readers", () => {
    renderWorkspace(fakeSource(workspaceOf(INTERLEAVED.slice(0, 7).concat(INTERLEAVED.slice(8)))));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2", "1.1.3", "1.1.4", "1.2", "2"]);
    expect(
      items()
        .map((item) => item.getAttribute("aria-level"))
        .join(""),
    ).toBe("112333321");
    expect(row("1.1.4")).toHaveAttribute("aria-posinset", "4");
    expect(row("1.1.4")).toHaveAttribute("aria-setsize", "4");
    expect(row("1.1.2")).not.toHaveAttribute("aria-expanded");
    expect(row("2")).toHaveAttribute("aria-posinset", "3");
  });

  it("says when a round was asked, and which round it grew from when that isn't the one above", () => {
    const time = new Date(2026, 10, 30, 14, 11).getTime();
    const asks = INTERLEAVED.map((ask) => ({ ...ask, startedAt: time }));
    renderWorkspace(fakeSource(workspaceOf(asks)));
    const when = askedAt(time);
    expect(contentOf("1")?.textContent).toBe(`1Ask a${when}`);
    expect(contentOf("1.1")?.textContent).toBe(`1.1Ask b${when}`);
    expect(contentOf("1.1.4")).toHaveTextContent(`from 1.1.2 · ${when}`);
    expect(row("1.1")).toHaveAccessibleName(`Round 1.1 · “Ask b” · from Look a1 · ${when}`);
    expect(row("1.1.4")).toHaveAccessibleName(/ · from 1\.1\.2 · Look g1 · /);
  });

  it("shows only the title of a round saved without its time", () => {
    renderWorkspace(fakeSource(workspaceOf(INTERLEAVED)));
    expect(contentOf("1.1")?.textContent).toBe("1.1Ask b");
  });

  it("writes the year of another year only", () => {
    const now = new Date(2026, 10, 30);
    expect(askedAt(new Date(2025, 10, 30).getTime(), now)).toContain("2025");
    expect(askedAt(new Date(2026, 0, 2).getTime(), now)).not.toContain("2026");
  });

  it("shows a running round's progress instead of its time", () => {
    const running = roundFrom("k", "b1", { seconds: null, variants: [] });
    renderWorkspace(fakeSource(workspaceOf([...INTERLEAVED, running])));
    expect(contentOf("1.1.5")).toHaveTextContent(/Ask k0 of 1 ready$/);
  });

  it("marks the rounds that led to the selected one, in words too", async () => {
    const { user } = renderWorkspace(fakeSource(workspaceOf(INTERLEAVED)));
    await user.click(contentOf("1.1.4")!);
    for (const number of ["1", "1.1", "1.1.1", "1.1.2"]) {
      expect(row(number)).toHaveAccessibleName(/ · led to Round 1\.1\.4$/);
      expect(within(row(number)).getByText(number)).toHaveClass("border-foreground", "text-foreground");
    }
    for (const number of ["1.1.3", "1.1.4", "1.2", "2"]) {
      expect(row(number)).not.toHaveAccessibleName(/led to/);
      expect(within(row(number)).getByText(number).classList.contains("text-foreground")).toBe(false);
    }
    await user.click(contentOf("1.1.1")!);
    expect(row("1.1.2")).not.toHaveAccessibleName(/led to/);
    expect(row("1.1")).toHaveAccessibleName(/ · led to Round 1\.1\.1$/);
  });

  it("adds the first ready variant's name to a title more than one round has", () => {
    const asks = [
      roundFrom("a", "original", { text: "Calmer", variants: ["a1", "a2"] }),
      roundFrom("b", "original", { text: "Calmer" }),
      roundFrom("c", "original", { text: "Bolder" }),
      roundFrom("d", "original", { text: "Calmer", variants: [], seconds: null }),
    ];
    const snapshot = workspaceOf(asks);
    const variants = snapshot.tree.variants.map((each) =>
      each.id === "a1" ? variant("a1", "original", { state: "drafting" }) : each,
    );
    renderWorkspace(fakeSource({ ...snapshot, tree: { ...snapshot.tree, variants } }));
    expect(within(row("1")).getByText("Calmer: Look a2")).toBeVisible();
    expect(within(row("2")).getByText("Calmer: Look b1")).toBeVisible();
    expect(within(row("3")).getByText("Bolder")).toBeVisible();
    expect(within(row("4")).getByText("Calmer")).toBeVisible();
  });

  it("uses the same number in the section, Details, the ask box and the running strip", async () => {
    const running = roundFrom("k", "g1", { seconds: null, variants: [] });
    const { user, publish } = renderWorkspace(fakeSource(workspaceOf(INTERLEAVED)));
    await user.click(contentOf("1.1.2")!);
    expect(screen.getByRole("region", { name: "Round 1.1.2" })).toBeVisible();
    await user.click(card("Look g1"));
    expect(within(details()).getByRole("region", { name: "Round 1.1.2 ask" })).toBeVisible();
    await user.click(
      within(screen.getByRole("region", { name: "Round 1.1.2 ask" })).getByRole("button", { name: /Edit/ }),
    );
    expect(screen.getByRole("region", { name: "Editing a round" })).toHaveTextContent(
      "Editing Round 1.1.2 · from Look f1",
    );
    act(() => publish(workspaceOf([...INTERLEAVED, running])));
    expect(screen.getByRole("region", { name: "Running ask" })).toHaveTextContent("Round 1.1.5");
  });

  it("with Path only shows just the rounds that led to the phone, as the phone changes", async () => {
    const { user, publish } = renderWorkspace(fakeSource(workspaceOf(INTERLEAVED, "g1")));
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2"]);
    expect(row("1.1.2")).toHaveAttribute("aria-setsize", "2");
    act(() => publish(workspaceOf([...INTERLEAVED, roundFrom("k", "b1")], "g1")));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2"]);
    act(() => publish(workspaceOf([...INTERLEAVED, roundFrom("k", "b1")], "j1")));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2", "1.1.4"]);
    await user.click(contentOf("1.1")!);
    expect(numbersShown()).toEqual(["1", "1.1"]);
  });

  it("folds and reopens the flat list from its row, and ← goes up to it from any round in the list", async () => {
    const { user } = renderWorkspace(fakeSource(workspaceOf(INTERLEAVED)));
    row("1.1.4").focus();
    await user.keyboard("{ArrowLeft}");
    expect(row("1.1")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(numbersShown()).toEqual(["1", "1.1", "1.2", "2"]);
    await user.click(row("1.1").querySelector("[data-chevron]")!);
    expect(numbersShown()).toContain("1.1.4");
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(numbersShown()).toEqual(["1", "2"]);
  });
});

describe("a long group", () => {
  const followUps = (count: number) =>
    Array.from({ length: count }, (_, index) => roundFrom(`f${index + 1}-`, "a1"));
  const longGroup = (count: number) => workspaceOf([roundFrom("a", "original"), ...followUps(count)]);

  it("of eight shows every round", () => {
    renderWorkspace(fakeSource(longGroup(8)));
    expect(numbersShown()).toEqual(["1", ...Array.from({ length: 8 }, (_, index) => `1.${index + 1}`)]);
  });

  it("of nine or more shows the newest five, and the rest from the keyboard", async () => {
    const { user } = renderWorkspace(fakeSource(longGroup(10)));
    expect(numbersShown()).toEqual(["1", "Show 5 older", "1.6", "1.7", "1.8", "1.9", "1.10"]);
    expect(row("1.6")).toHaveAttribute("aria-posinset", "6");
    expect(row("1.6")).toHaveAttribute("aria-setsize", "10");
    row("1").focus();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(numbersShown()).toHaveLength(11);
    expect(row("1.1")).toHaveFocus();
    await pickTreeOption(user, "menuitem", "Collapse all");
    await user.click(row("1").querySelector("[data-chevron]")!);
    expect(numbersShown()).toContain("Show 5 older");
  });

  it("keeps the rounds others grew from, and the phone's and selected rounds, with the rest behind one row", async () => {
    const asks = [...longGroup(12).asks, roundFrom("k", "f2-1")].map((ask) =>
      ask.id === "f6-" ? { ...ask, variants: [] } : ask,
    );
    const { user } = renderWorkspace(fakeSource(workspaceOf(asks, "f4-1")));
    const NEWEST = ["1.8", "1.9", "1.10", "1.11", "1.12"];
    expect(numbersShown()).toEqual(["1", "Show 5 older", "1.2", "1.4", ...NEWEST]);
    await user.click(within(tree()).getByRole("treeitem", { name: "Show 5 older" }));
    // With nothing to show, Round 1.6 is selected while the phone stays on Round 1.4.
    await user.click(contentOf("1.6")!);
    await pickTreeOption(user, "menuitem", "Collapse all");
    expect(numbersShown()).toEqual(["1", "Show 4 older", "1.2", "1.4", "1.6", ...NEWEST]);
  });

  it("moves focus to the selected row when a new round hides the row with focus", () => {
    const { publish } = renderWorkspace(fakeSource(workspaceOf(longGroup(8).asks, "a1")));
    act(() => row("1.1").focus());
    act(() => publish(workspaceOf(longGroup(9).asks, "a1")));
    expect(row("1")).toHaveFocus();
  });

  it("at the top does the same, after your current screen", async () => {
    const asks = Array.from({ length: 9 }, (_, index) => roundFrom(`t${index}-`, "original"));
    const { user } = renderWorkspace(fakeSource(workspaceOf(asks)));
    expect(numbersShown()).toEqual(["Show 4 older", "5", "6", "7", "8", "9"]);
    expect(row("5")).toHaveAttribute("aria-posinset", "6");
    await user.click(within(tree()).getByRole("treeitem", { name: "Show 4 older" }));
    expect(numbersShown()).toHaveLength(9);
  });
});
