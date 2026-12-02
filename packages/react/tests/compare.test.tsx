import type { VariantStatus } from "@codual/variants-core/browser";
import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { fakeSource } from "./helpers/acme.js";
import { preview, renderWorkspace } from "./helpers/render.js";
import { roundFrom, row, workspaceOf } from "./helpers/rounds.js";

/** Round 1 (a1, a2) and Round 2 (c1). */
const ROUNDS = [
  roundFrom("a", "original", { variants: ["a1", "a2"], count: 2 }),
  roundFrom("c", "original", { text: "Other" }),
];
const rendered = (asks: readonly Ask[] = ROUNDS) => renderWorkspace(fakeSource(workspaceOf(asks, "a1")));
/** The workspace with a1 on the phone and a2's status changed. */
function withA2(status: VariantStatus): VariantsSnapshot {
  const snapshot = workspaceOf(ROUNDS, "a1");
  const variants = snapshot.tree.variants.map((each) => (each.id === "a2" ? { ...each, status } : each));
  return { ...snapshot, tree: { ...snapshot.tree, variants } };
}
const compareButton = () =>
  within(preview()).getByRole("button", { name: /^(Compare|Click another design)$/ });
const compared = () => screen.queryByRole("region", { name: "Compare" });
const names = () =>
  within(compared()!)
    .getAllByRole("group")
    .map((group) => group.getAttribute("aria-label"));
const card = (name: string) =>
  within(screen.getByRole("list", { name: "Round variants" })).getByRole("button", {
    name: new RegExp(`^[^,]+, ${name},`),
  });
const askBox = () => screen.getByRole("form", { name: "Ask for variants" });
const selectedRound = () => screen.getByRole("treeitem", { selected: true });

type User = ReturnType<typeof rendered>["user"];
async function compareWith(user: User, name: string) {
  await user.click(compareButton());
  await user.click(card(name));
}

describe("Compare", () => {
  it("shows a design from another round beside the phone's, and leaves the phone and the ask alone", async () => {
    const { source, user, publish } = rendered();
    await user.click(compareButton());
    expect(compareButton()).toHaveTextContent("Click another design");
    await user.click(within(row("2")).getByText("2"));
    expect(selectedRound()).toBe(row("2"));
    expect(compared()).toBeNull();
    await user.click(card("Look c1"));
    expect(names()).toEqual(["Look a1", "Look c1"]);
    expect(card("Look c1")).toHaveAccessibleName(/, compared/);
    expect(screen.getByText("Comparing Look a1 and Look c1")).toBeInTheDocument();
    expect(askBox()).toHaveTextContent("Explore from Look a1");
    await user.keyboard("]");
    await user.type(within(askBox()).getByRole("textbox"), "Calmer{Enter}");
    expect(source.ask.mock.lastCall?.[0]).toMatchObject({ from: "a1" });
    act(() => publish(workspaceOf([...ROUNDS, roundFrom("d", "a1")], "a1")));
    expect(names()).toEqual(["Look a1", "Look c1"]);
    expect(source.pick).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(compareButton()).toHaveFocus();
    expect(selectedRound()).toBe(row("1"));
  });

  it("swaps the second, your current screen too, and Done leaves the phone as it was", async () => {
    const { source, user } = rendered();
    await compareWith(user, "Look a2");
    await user.click(within(row("2")).getByText("2"));
    await user.click(card("Look c1"));
    expect(names()).toEqual(["Look a1", "Look c1"]);
    await user.click(screen.getByRole("treeitem", { name: /^Your current screen/ }));
    await user.click(
      within(screen.getByRole("region", { name: "Your current screen" })).getByRole("button", {
        name: /^Your current screen, /,
      }),
    );
    expect(names()).toEqual(["Look a1", "Your current screen"]);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(source.pick).not.toHaveBeenCalled();
    expect(compared()).toBeNull();
    expect(compareButton()).toHaveFocus();
    expect(askBox()).toHaveTextContent("Explore from Look a1");
  });

  it("compares a design chosen from the thread's cards, with no Keep button, and closes with Escape", async () => {
    const { source, user } = rendered();
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    await user.click(compareButton());
    await user.click(
      within(screen.getByRole("list", { name: "Round 1 variants" })).getByRole("button", {
        name: /^Round 1, Look a2, /,
      }),
    );
    expect(names()).toEqual(["Look a1", "Look a2"]);
    expect(screen.queryByRole("button", { name: /^Keep/ })).toBeNull();
    await user.keyboard("{Escape}");
    expect(compared()).toBeNull();
    expect(source.pick).not.toHaveBeenCalled();
    expect(within(preview()).getByRole("img", { name: "Look a1" })).toBeVisible();
  });

  it("is left by pressing it again or Escape, has the Selector off meanwhile, and can't choose a drafting design", async () => {
    const { user } = renderWorkspace(fakeSource(withA2({ state: "drafting" })));
    const selector = screen.getByRole("button", { name: /Selector/ });
    await user.keyboard("s");
    expect(selector).toHaveAttribute("aria-pressed", "true");
    await user.click(compareButton());
    await user.keyboard("s");
    expect(selector).toHaveAttribute("aria-disabled", "true");
    expect(selector).toHaveAttribute("aria-pressed", "false");
    await user.click(card("Look a2"));
    expect(compared()).toBeNull();
    await user.click(compareButton());
    expect(compareButton()).toHaveTextContent("Compare");
    await user.click(compareButton());
    await user.keyboard("{Escape}");
    expect(compareButton()).toHaveTextContent("Compare");
    await user.click(compareButton());
    await user.click(within(row("2")).getByText("2"));
    await user.click(card("Look c1"));
    await user.keyboard("{Escape}");
    expect(compared()).toBeNull();
    expect(compareButton()).toHaveFocus();
  });

  it("ends when the second design goes, or on another screen, leaving the keyboard where it was", async () => {
    const { user, publish } = rendered();
    await compareWith(user, "Look a2");
    act(() => publish(withA2({ state: "rejected", reason: "Changed the layout." })));
    expect(compared()).toBeNull();
    expect(compareButton()).not.toHaveFocus();
    expect(within(preview()).getByRole("heading", { level: 2 })).toHaveTextContent("Look a1");
    await user.click(compareButton());
    act(() => publish({ ...workspaceOf(ROUNDS, "a1"), screen: "home" }));
    expect(compareButton()).toHaveTextContent("Compare");
  });

  it("is off with no other design, but still leaves once every other goes while choosing", async () => {
    const { user, publish } = renderWorkspace(fakeSource(workspaceOf([roundFrom("a", "original")])));
    await user.click(compareButton());
    act(() => publish(workspaceOf([])));
    expect(compareButton()).not.toHaveAttribute("aria-disabled");
    await user.click(compareButton());
    expect(compareButton()).toHaveTextContent("Compare");
    expect(compareButton()).toHaveAttribute("aria-disabled", "true");
  });
});
