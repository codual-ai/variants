import { act, fireEvent, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { scopeChip } from "./helpers/ask-chips.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

const section = (name: string) => screen.getByRole("region", { name });
const askForm = () => screen.getByRole("form", { name: "Ask for variants" });
const askBox = () => screen.getByRole("textbox", { name: "Your ask" });

/** Acme with Round 1.1 grown from Dark premium, its Gold on the phone. */
function deeper(): VariantsSnapshot {
  const snapshot = acmeSnapshot();
  const round2: Ask = {
    ...snapshot.asks[0]!,
    id: "r2",
    from: "dark",
    text: "Bolder",
    quickAsk: null,
    variants: ["gold"],
  };
  return {
    ...snapshot,
    tree: { current: "gold", variants: [...snapshot.tree.variants, variant("gold", "dark")] },
    details: { ...snapshot.details, gold: { ...snapshot.details.dark!, name: "Gold" } },
    asks: [...snapshot.asks, round2],
  };
}

describe("an ask", () => {
  it("starts from what's on the phone, however it got there", async () => {
    const { source, user } = renderWorkspace();
    expect(askForm()).toHaveTextContent("Explore from your current screen");
    await user.click(card("Dark premium"));
    expect(askForm()).toHaveTextContent("Explore from Dark premium");
    expect(source.pick).toHaveBeenLastCalledWith("paywall", "dark");
    await user.keyboard("]");
    expect(askForm()).toHaveTextContent("Explore from Warm minimal");
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(askForm()).toHaveTextContent("Refine Warm minimal");
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ from: "minimal", mode: "refine" }));
  });

  it("explores from your current screen while that is on the phone, after a Refine too", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    await user.click(screen.getByRole("treeitem", { name: "Your current screen" }));
    expect(askForm()).toHaveTextContent("Explore from your current screen");
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ from: "original", mode: "explore" }));
  });

  it("keeps the draft and starts from the one named as it's sent, when the phone changes while typing", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.type(askBox(), "Bolder");
    await user.click(card("Warm minimal"));
    expect(askBox()).toHaveValue("Bolder");
    expect(askForm()).toHaveTextContent("Explore from Warm minimal");
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ text: "Bolder", from: "minimal" }));
  });

  it("waits for a variant still being drafted, saying why", async () => {
    const snapshot = acmeSnapshot();
    const drafting = (state: "drafting" | "accepted") => ({
      ...snapshot,
      tree: {
        current: "dark",
        variants: snapshot.tree.variants.map((each) =>
          each.id === "dark" ? { ...each, status: { state } } : each,
        ),
      },
    });
    const { source, publish, user } = renderWorkspace(fakeSource(drafting("drafting")));
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.ask).not.toHaveBeenCalled();
    expect(askForm()).toHaveTextContent("Wait for this variant to be drafted, or show another one.");
    act(() => publish(drafting("accepted")));
    expect(askBox()).toHaveValue("Bolder");
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ from: "dark" }));
  });

  it("can start from a variant whose preview failed", async () => {
    const snapshot = acmeSnapshot();
    const failed = {
      ...snapshot.details.dark!,
      screens: {},
      preview: { phase: "failed", reason: "" } as const,
    };
    const { source, user } = renderWorkspace(
      fakeSource({ ...snapshot, details: { ...snapshot.details, dark: failed } }),
    );
    await user.click(card("Dark premium"));
    expect(askForm()).toHaveTextContent("Explore from Dark premium");
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ from: "dark" }));
  });
});

describe("the phone", () => {
  it("opens on the variant the screen was left on, drawn or not, which asks start from", () => {
    const snapshot = acmeSnapshot();
    const waiting = {
      ...snapshot.details.dark!,
      screens: {},
      preview: { phase: "waiting", position: 1 } as const,
    };
    renderWorkspace(
      fakeSource({
        ...snapshot,
        tree: { ...snapshot.tree, current: "dark" },
        details: { ...snapshot.details, dark: waiting },
      }),
    );
    expect(within(preview()).getByRole("heading", { name: "Dark premium" })).toBeVisible();
    expect(askForm()).toHaveTextContent("Explore from Dark premium");
  });

  it("is this window's own: another window's doesn't change it, and focus says which is in use", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    act(() => publish({ ...acmeSnapshot(), tree: { ...acmeSnapshot().tree, current: "minimal" } }));
    expect(askForm()).toHaveTextContent("Explore from Dark premium");
    expect(within(preview()).getByRole("heading", { name: "Dark premium" })).toBeVisible();
    source.pick.mockClear();
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(source.pick.mock.calls).toEqual([["paywall", "dark"]]);
  });

  it("stays as it is while an ask finishes", async () => {
    const finished = deeper();
    const [first, second] = finished.asks;
    const running = { ...second!, variants: [], seconds: null };
    const { publish, user } = renderWorkspace(fakeSource({ ...acmeSnapshot(), asks: [first!, running] }));
    await user.click(card("Warm minimal"));
    act(() => publish(finished));
    expect(within(preview()).getByRole("heading", { name: "Warm minimal" })).toBeVisible();
    expect(askForm()).toHaveTextContent("Explore from Warm minimal");
  });

  it("goes back to the variant the screen was left on once its own is gone, keeping the draft", async () => {
    const snapshot = acmeSnapshot();
    const { publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.type(askBox(), "Calmer");
    act(() =>
      publish({
        ...snapshot,
        tree: { ...snapshot.tree, variants: snapshot.tree.variants.filter(({ id }) => id !== "dark") },
      }),
    );
    expect(askForm()).toHaveTextContent("Explore from your current screen");
    expect(askBox()).toHaveValue("Calmer");
  });

  it("opens another screen on what that screen was left on, ending an edit and clearing a part", async () => {
    const snapshot = acmeSnapshot();
    const home = { ...snapshot, screen: "home", tree: { ...snapshot.tree, current: "minimal" } };
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(within(section("Round 1")).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    act(() => publish(home));
    expect(askForm()).toHaveTextContent("Explore from Warm minimal");
    expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
    expect(askBox()).toHaveValue("More like this");
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ from: "minimal" }));
    act(() => publish(snapshot));
    expect(askForm()).toHaveTextContent("Explore from your current screen");
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
  });
});

describe("a part", () => {
  const selectPlans = async (user: UserEvent) => {
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
  };

  it("goes with its screen, though both screens show their current one", async () => {
    const { publish, user } = renderWorkspace();
    await selectPlans(user);
    act(() => publish({ ...acmeSnapshot(), screen: "home" }));
    act(() => publish(acmeSnapshot()));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
  });

  it("can be chosen on any variant, and goes once another is on the phone", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await selectPlans(user);
    expect(scopeChip()).toHaveTextContent(/^Changes: Plans$/);
    await user.click(card("Warm minimal"));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
    await user.click(card("Dark premium"));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
    await selectPlans(user);
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "dark",
        selection: { kind: "part", screen: "paywall", part: "plans" },
      }),
    );
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
  });

  it("dragged out goes too", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    const phone = within(preview()).getByText("Click a section, or drag to select an area.").parentElement!;
    vi.spyOn(phone, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 400));
    phone.setPointerCapture = () => {};
    fireEvent.pointerDown(phone, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(phone, { clientX: 120, clientY: 200 });
    fireEvent.pointerUp(phone, { clientX: 120, clientY: 200 });
    expect(scopeChip()).toHaveTextContent(/^Changes: Selected area$/);
    await user.click(card("Warm minimal"));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
    await user.click(card("Dark premium"));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
  });

  it("of a round being edited stays while looking at another variant, where the Selector is off", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(within(section("Round 1")).getByRole("button", { name: "Edit" }));
    await selectPlans(user);
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(card("Warm minimal"));
    expect(screen.getByRole("button", { name: /^Selector/ })).toBeDisabled();
    expect(scopeChip()).toHaveTextContent(/^Changes: Plans$/);
    expect(screen.queryByRole("button", { name: "Deselect Plans" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Editing a round" })).toHaveTextContent(
      "Editing Round 1 · from your current screen",
    );
    expect(askForm()).toHaveTextContent("Explore from your current screen");
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "original",
        selection: { kind: "part", screen: "paywall", part: "plans" },
      }),
    );
  });
});

describe("editing a round whose starting point is gone", () => {
  it("ends, keeping the words, and starts from what's on the phone", async () => {
    const snapshot = deeper();
    const { source, publish, user } = renderWorkspace(fakeSource(snapshot));
    await user.click(within(section("Round 1.1")).getByRole("button", { name: "Edit" }));
    expect(askForm()).toHaveTextContent("Explore from Dark premium");
    const variants = snapshot.tree.variants.filter(({ id }) => id !== "dark");
    act(() => publish({ ...snapshot, tree: { current: "minimal", variants } }));
    expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
    expect(askForm()).toHaveTextContent("Explore from Warm minimal");
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ text: "Bolder", from: "minimal" }));
  });
});
