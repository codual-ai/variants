import { act, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { VariantsSnapshot } from "../src/types.js";
import { fakeSource } from "./helpers/acme.js";
import { card, pickTreeOption, preview, renderWorkspace } from "./helpers/render.js";
import { numbersShown, roundFrom, row, workspaceOf } from "./helpers/rounds.js";

/** Rounds 1 (a), 1.1 (b), 2 (c), 1.1.1 (d) and 1.2 (e). */
const ROUNDS = [
  roundFrom("a", "original"),
  roundFrom("b", "a1"),
  roundFrom("c", "original"),
  roundFrom("d", "b1"),
  roundFrom("e", "a1"),
];
const rendered = (current: string, more: Partial<VariantsSnapshot> = {}) =>
  renderWorkspace(fakeSource({ ...workspaceOf(ROUNDS, current), ...more }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const askForm = () => screen.getByRole("form", { name: "Ask for variants" });

async function choose(user: UserEvent, ...numbers: readonly string[]) {
  await pickTreeOption(user, "menuitem", "Archive…");
  for (const number of numbers) await user.click(within(row(number)).getByText(number));
}

describe("Archive", () => {
  it("checks what's under a round, keeps a thin row over kept ones, and never changes or reuses a number", async () => {
    const { source, user, publish } = rendered("e1");
    await choose(user, "1", "1.2");
    expect(row("1")).toHaveAttribute("aria-checked", "mixed");
    expect(row("1.1")).toHaveAttribute("aria-checked", "true");
    expect(row("1.2")).toHaveAttribute("aria-checked", "false");
    await user.click(button("Archive 3"));
    expect(source.archive.mock.lastCall).toEqual(["paywall", ["a", "b", "d"], true]);
    expect(numbersShown()).toEqual(["1", "1.2", "2"]);
    expect(row("1")).toHaveAccessibleName(/ · archived · /);
    expect(screen.getByRole("tabpanel")).not.toHaveTextContent("Look a1");
    expect(screen.getByText(/^2 rounds · 2 variants/)).toBeInTheDocument();
    await user.click(within(row("1")).getByText("1"));
    expect(row("1")).toHaveAttribute("aria-selected", "false");
    await choose(user, "1");
    expect(row("1.2")).toHaveAttribute("aria-checked", "false");
    await user.click(button("Cancel"));
    const more = [...ROUNDS, roundFrom("f", "e1"), roundFrom("g", "original")];
    act(() => publish({ ...workspaceOf(more, "e1"), archived: source.snapshot().archived }));
    await user.click(within(row("1.2")).getByText("1.2"));
    expect(numbersShown()).toEqual(["1", "1.2", "1.2.1", "2", "3"]);
    await user.click(button("Restore Round 1"));
    expect(source.archive.mock.lastCall).toEqual(["paywall", ["a", "b", "d"], false]);
    expect(numbersShown()).toEqual(["1", "1.1", "1.2", "1.2.1", "2", "3"]);
  });

  it("moves the phone and the ask to the nearest kept design, or your current screen, and keeps the draft", async () => {
    const { user } = rendered("d1");
    await user.type(within(askForm()).getByRole("textbox"), "Warmer");
    await choose(user, "1.1");
    await user.click(button("Archive 2"));
    expect(askForm()).toHaveTextContent("Explore from Look a1");
    await pickTreeOption(user, "menuitem", "Archive…");
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await user.click(button("Archive 3"));
    expect(askForm()).toHaveTextContent("Explore from your current screen");
    expect(within(askForm()).getByRole("textbox")).toHaveValue("Warmer");
  });

  it("says why a round can't be archived, that your code stays, and when it wasn't saved", async () => {
    const notArchivable = {
      a: "Can’t be archived while a round from it is being made",
      c: "Can’t be archived while it’s being made",
    };
    const used = { variant: "e1", diffUrl: "", canUndo: false };
    const { source, user } = rendered("a1", { notArchivable, used });
    await choose(user, "2", "1");
    expect(row("2")).toHaveTextContent(notArchivable.c);
    for (const number of ["1", "1.2", "2"]) expect(row(number)).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("treeitem", { name: /^Your current screen/ })).toHaveTextContent(
      "Can’t be archived",
    );
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    expect(
      screen.getByText("Look e1 is in your code. Archiving it leaves your code as it is."),
    ).toBeInTheDocument();
    source.archive.mockResolvedValueOnce({ ok: false, reason: "Codual couldn't save it to disk." });
    await user.click(button("Archive 3"));
    expect(screen.getByRole("alert")).toHaveTextContent("Not archived. Codual couldn't save it to disk.");
    expect(row("1.2")).toHaveAttribute("aria-checked", "true");
    await user.click(within(row("1.2")).getByText("1.2"));
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(button("Cancel"));
    expect(row("1.2")).not.toHaveAttribute("aria-checked");
  });

  it("lists the archived rounds, restoring each with what was archived under it, or all", async () => {
    const { source, user, publish } = rendered("a1", { archived: ["b", "d", "c"] });
    expect(numbersShown()).toEqual(["1", "1.2"]);
    await user.click(button("Archived (3)"));
    await user.click(button("Expand variants"));
    expect(screen.getByRole("list", { name: "Archived rounds" })).toBeVisible();
    await user.click(button("Restore Round 1.1"));
    expect(source.archive.mock.lastCall).toEqual(["paywall", ["b", "d"], false]);
    expect(button("Restore Round 2")).toHaveFocus();
    await user.click(button("Restore all"));
    expect(source.archive.mock.lastCall).toEqual(["paywall", ["c"], false]);
    expect(button("Tree options")).toHaveFocus();
    await user.click(button("Show rounds"));
    act(() => publish({ ...source.snapshot(), archived: ["c"] }));
    expect(button("Archived (1)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to Variants" })).toBeNull();
  });

  it("leaves the thread where it is when a round archived before the page opened is restored", async () => {
    const { user } = rendered("a1", { archived: ["b", "d"] });
    await user.click(button("Archived (2)"));
    await user.click(button("Restore Round 1.1"));
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    const thread = screen.getByRole("list", { name: "Asks that led here" });
    expect(thread).toHaveTextContent("Ask e");
    expect(thread).not.toHaveTextContent("Ask b");
  });

  it("gives the keyboard back to Archived (n) with every round archived", async () => {
    const { user } = rendered("original", { archived: ["a", "b", "c", "d", "e"] });
    await user.click(button("Archived (5)"));
    await user.click(button("Back to Variants"));
    expect(button("Archived (5)")).toHaveFocus();
  });

  it("keeps only an archived round's words in the thread, and doesn't end on one", async () => {
    const { source, user, publish } = rendered("b1", { archived: ["a"] });
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    const thread = () => screen.getByRole("list", { name: "Asks that led here" });
    expect(thread()).toHaveTextContent("Ask a · Round 1 · archived");
    expect(within(thread()).queryByRole("button", { name: /Look a1/ })).toBeNull();
    act(() => publish({ ...source.snapshot(), archived: ["b"] }));
    expect(thread()).not.toHaveTextContent("Ask b");
  });

  it("ends Compare once the second design is archived in another window", async () => {
    const { source, user, publish } = rendered("a1");
    await user.click(within(preview()).getByRole("button", { name: "Compare" }));
    await user.click(card("Look e1"));
    expect(screen.getByRole("region", { name: "Compare" })).toBeInTheDocument();
    act(() => publish({ ...source.snapshot(), archived: ["e"] }));
    expect(screen.queryByRole("region", { name: "Compare" })).toBeNull();
  });

  it("keeps a thin row for an archived round a kept one grew from, so the tree, the path and the thread reach it", async () => {
    const chain = [
      roundFrom("a", "original"),
      roundFrom("b", "a1"),
      roundFrom("c", "b1"),
      roundFrom("d", "c1"),
    ];
    const { user } = renderWorkspace(fakeSource({ ...workspaceOf(chain, "d1"), archived: ["c"] }));
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2"]);
    expect(row("1.1.1")).toHaveAccessibleName(/ · archived/);
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.1.2"]);
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    const thread = screen.getByRole("list", { name: "Asks that led here" });
    expect(thread).toHaveTextContent("Ask a");
    expect(thread).toHaveTextContent("Ask c · Round 1.1.1 · archived");
  });

  it("leaves the thread where it is when a round archived elsewhere is restored", async () => {
    const { source, user, publish } = rendered("b1");
    act(() => publish({ ...source.snapshot(), archived: ["e"] }));
    await user.click(within(row("1.1.1")).getByText("1.1.1"));
    act(() => publish({ ...source.snapshot(), archived: [] }));
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    const thread = screen.getByRole("list", { name: "Asks that led here" });
    expect(thread).toHaveTextContent("Ask d");
    expect(thread).not.toHaveTextContent("Ask e");
  });

  it("shows no archived design among a kept version's versions, and edits from the nearest kept start", async () => {
    const refined = [roundFrom("a", "original"), roundFrom("b", "a1", { mode: "refine" })];
    const { source, user, publish } = renderWorkspace(fakeSource(workspaceOf(refined, "b1")));
    expect(screen.getByRole("list", { name: /^Versions of / })).toBeInTheDocument();
    act(() => publish({ ...source.snapshot(), archived: ["a"] }));
    expect(screen.queryByRole("list", { name: /^Versions of / })).toBeNull();
    await user.click(button(/^Edit/));
    expect(askForm()).toHaveTextContent("your current screen");
    expect(askForm()).not.toHaveTextContent("Look a1");
  });

  it("gives every round a row while choosing, so Select all takes none that's hidden", async () => {
    const many = Array.from({ length: 10 }, (_, index) => roundFrom(`r${index}`, "original"));
    const { user } = renderWorkspace(fakeSource(workspaceOf(many, "r91")));
    expect(screen.getByRole("treeitem", { name: /^Show \d older$/ })).toBeInTheDocument();
    await choose(user);
    expect(numbersShown()).toHaveLength(10);
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByText("10 selected")).toBeInTheDocument();
  });

  it("checks a row with Space or Enter, drops one that starts being made, and sends once", async () => {
    const { source, user, publish } = rendered("a1");
    await choose(user);
    act(() => row("2").focus());
    await user.keyboard(" ");
    expect(row("2")).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Enter}");
    expect(row("2")).toHaveAttribute("aria-checked", "false");
    await user.keyboard("{Enter}");
    act(() => row("1.2").focus());
    await user.keyboard(" ");
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    act(() =>
      publish({ ...source.snapshot(), notArchivable: { c: "Can’t be archived while it’s being made" } }),
    );
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    source.archive.mockReturnValueOnce(new Promise(() => {}));
    await user.dblClick(button("Archive 1"));
    expect(source.archive.mock.calls).toEqual([["paywall", ["e"], true]]);
  });

  it("opens every round and turns Path only off while choosing, and puts both back after Cancel or archiving", async () => {
    const { user } = rendered("b1");
    await pickTreeOption(user, "menuitem", "Collapse all");
    await pickTreeOption(user, "menuitemcheckbox", "Path only");
    const before = numbersShown();
    expect(before).not.toContain("2");
    await choose(user);
    expect(numbersShown()).toEqual(["1", "1.1", "1.1.1", "1.2", "2"]);
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByText("5 selected")).toBeInTheDocument();
    await user.click(button("Cancel"));
    expect(numbersShown()).toEqual(before);
    await choose(user, "2");
    await user.click(button("Archive 1"));
    expect(numbersShown()).toEqual(before);
    expect(button("Path only: turn off")).toBeInTheDocument();
  });
});
