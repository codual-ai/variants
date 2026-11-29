import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { layoutRounds } from "../src/tree/round-layout.js";
import type { Ask, VariantDetails, VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const roundFrom = (id: string, from: string, variants: readonly string[]): Ask => ({
  ...acmeSnapshot().asks[0]!,
  id,
  from,
  text: id,
  quickAsk: null,
  variants: [...variants],
});

/** Acme with a second round from "Dark premium" and a third back from the original. */
function threeRounds(): VariantsSnapshot {
  const snapshot = acmeSnapshot();
  const added = { gold: "dark", night: "dark", coral: "original", late: "dark" } as const;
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
      gold: { ...snapshot.details.dark!, name: "Gold" },
      night: { ...snapshot.details.dark!, name: "Night" },
      coral: { ...snapshot.details.dark!, name: "Coral" },
      late: { ...snapshot.details.dark!, name: "Late" },
    },
    asks: [
      ...snapshot.asks,
      roundFrom("r2", "dark", ["gold", "night"]),
      roundFrom("r3", "original", ["coral"]),
    ],
  };
}

const withDetails = (patch: Partial<VariantDetails>, id = "minimal") => {
  const snapshot = acmeSnapshot();
  const minimal = snapshot.details[id]!;
  const unseen = { ...minimal.screens.ios![0]!, image: null };
  const changed = { ...minimal, screens: { ios: [unseen] }, ...patch };
  return { ...snapshot, details: { ...snapshot.details, [id]: changed } };
};

describe("a tree of several rounds", () => {
  it("shows the rounds in the order they were asked, with a line only from a card in the row right above", () => {
    const later = [...threeRounds().asks, roundFrom("r4", "dark", ["late"])];
    const layout = layoutRounds("original", later);
    expect(layout.rows.map((row) => row.ask.id)).toEqual(["r1", "r2", "r3", "r4"]);
    expect(layout.trunks.get("r2")).toHaveLength(2);
    // Round 4 grew from Dark premium, rows up: its label names it instead of a line running past the others.
    expect(layout.trunks.has("r4")).toBe(false);
    expect(layout.trunks.has("r3")).toBe(false);
  });

  it("names each round with what was asked and where it grew from", () => {
    renderWorkspace(fakeSource(threeRounds()));
    const tree = screen.getByRole("complementary", { name: "Variants" });
    expect(within(tree).getByRole("button", { name: "Round 3 · “r3” · from Current" })).toBeVisible();
    expect(within(tree).getByRole("button", { name: /^Round 2 · “r2” · from Dark premium/ })).toBeVisible();
  });

  it("folds rounds off your path to one row, which opens when clicked", async () => {
    const { user } = renderWorkspace(fakeSource(threeRounds()));
    const tree = screen.getByRole("complementary", { name: "Variants" });
    const second = within(tree).getByRole("button", { name: /^Round 2 · / });
    expect(second).toHaveAttribute("aria-expanded", "false");
    expect(second).toHaveTextContent("Gold, Night");
    expect(within(tree).queryByRole("button", { name: /, Gold,/ })).not.toBeInTheDocument();
    await user.click(second);
    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(card("Gold")).toBeVisible();
    expect(within(tree).getByRole("button", { name: "Round 3 · “r3” · from Current" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("folds and opens the newest round from its label, by click or keyboard", async () => {
    const { user } = renderWorkspace(fakeSource(threeRounds()));
    const tree = screen.getByRole("complementary", { name: "Variants" });
    const newest = within(tree).getByRole("button", { name: /^Round 3 · / });
    expect(newest).toHaveAttribute("aria-expanded", "true");
    await user.click(newest);
    expect(newest).toHaveAttribute("aria-expanded", "false");
    expect(within(tree).queryByRole("button", { name: /, Coral,/ })).not.toBeInTheDocument();
    newest.focus();
    await user.keyboard("{Enter}");
    expect(newest).toHaveAttribute("aria-expanded", "true");
    await user.keyboard(" ");
    expect(newest).toHaveAttribute("aria-expanded", "false");
  });

  it("folds the round on your path without changing the phone, and opens it again when one of its variants is previewed", async () => {
    const { user } = renderWorkspace(fakeSource(threeRounds()));
    const tree = screen.getByRole("complementary", { name: "Variants" });
    const first = within(tree).getByRole("button", { name: /^Round 1 · / });
    await user.click(first);
    await user.click(card("Dark premium"));
    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(within(tree).queryByRole("button", { name: /, Dark premium,/ })).not.toBeInTheDocument();
    // With its card folded away, Tab still reaches the tree, on the root.
    expect(within(tree).getByRole("button", { name: /^Current/ })).toHaveAttribute("tabindex", "0");
    expect(
      within(screen.getByRole("region", { name: "Preview" })).getByRole("img", { name: "Dark premium" }),
    ).toBeVisible();
    await user.click(
      within(screen.getByRole("complementary", { name: "Details" })).getByRole("button", {
        name: "Next variant",
      }),
    );
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(card("Warm minimal")).toHaveAttribute("aria-pressed", "true");
  });

  it("follows the tree with the arrow keys: down into a round grown from a variant, up to where it grew from", async () => {
    const { user } = renderWorkspace(fakeSource(threeRounds()));
    await user.click(screen.getByRole("button", { name: /^Round 1 · / }));
    await user.click(card("Dark premium"));
    await user.keyboard("{ArrowDown}");
    expect(card("Gold")).toHaveAttribute("aria-pressed", "true");
    expect(card("Gold")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(card("Dark premium")).toHaveFocus();
    await user.keyboard("{Home}");
    const root = within(screen.getByRole("complementary", { name: "Variants" })).getByRole("button", {
      name: /^Current/,
    });
    expect(root).toHaveAttribute("aria-pressed", "true");
    expect(root).toHaveFocus();
  });

  it("says a card's place and preview in its name, with the words inside its picture and no corner badge", () => {
    renderWorkspace(fakeSource(withDetails({ preview: { phase: "drawing", startedAt: Date.now() } })));
    const minimal = card("Warm minimal");
    expect(minimal).toHaveAccessibleName(/^Round 1, Warm minimal, 2 of 2, preview on the way$/);
    expect(minimal).toHaveTextContent("Preview on the way");
    expect(minimal).not.toHaveTextContent(/\d:\d\d/);
    expect(minimal.querySelector("[title]")).toBeNull();
  });

  it.each([
    [{ phase: "waiting", position: 2 } as const, "Preview in line · 2nd", false],
    [{ phase: "blocked", reason: "another Codual window is using it" } as const, "Simulator busy", false],
    [{ phase: "drawing", startedAt: 0 } as const, "Preview on the way", true],
  ])("shows %o in words in the card's picture", (preview, words, isSpinning) => {
    renderWorkspace(fakeSource(withDetails({ preview })));
    expect(card("Warm minimal")).toHaveTextContent(words);
    expect(card("Warm minimal").querySelector(".animate-spin") !== null).toBe(isSpinning);
  });

  it("tries a failed preview again from its card without previewing it, and from the header for all once", async () => {
    const failed = { phase: "failed", reason: "" } as const;
    const { source, user } = renderWorkspace(fakeSource(withDetails({ preview: failed })));
    expect(card("Warm minimal")).toHaveAccessibleName(/, no preview$/);
    await user.click(screen.getByRole("button", { name: "Try again: Warm minimal" }));
    expect(source.retryPreview).toHaveBeenCalledWith("minimal");
    expect(card("Warm minimal")).toHaveAttribute("aria-pressed", "false");
    const all = screen.getByRole("button", { name: "1 without a preview · Try again" });
    await user.dblClick(all);
    expect(source.retryPreview).toHaveBeenCalledTimes(2);
  });
});

describe("the preview under the phone", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says when it is taking longer than usual, with no clock", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const startedAt = Date.now();
    const { publish } = renderWorkspace(
      fakeSource(withDetails({ preview: { phase: "drawing", startedAt } })),
    );
    act(() => publish(withDetails({ preview: { phase: "drawing", startedAt } })));
    fireEvent.click(card("Warm minimal"));
    const preview = screen.getByRole("region", { name: "Preview" });
    expect(preview).toHaveTextContent("Preview on the way");
    expect(preview).not.toHaveTextContent(/\d:\d\d/);
    act(() => {
      vi.advanceTimersByTime(130_000);
    });
    expect(preview).toHaveTextContent("Taking longer than usual");
    expect(preview).not.toHaveTextContent(/\d:\d\d/);
  });

  it("says why a preview failed, with Try again and the code changes", async () => {
    const failed = { phase: "failed", reason: "The simulator took too long" } as const;
    const { source, user } = renderWorkspace(fakeSource(withDetails({ preview: failed })));
    await user.click(card("Warm minimal"));
    const preview = screen.getByRole("region", { name: "Preview" });
    expect(preview).toHaveTextContent("No preview: The simulator took too long");
    expect(within(preview).getByRole("link", { name: "See code changes" })).toHaveAttribute(
      "href",
      "/diff/minimal",
    );
    await user.click(within(preview).getByRole("button", { name: "Try again" }));
    expect(source.retryPreview).toHaveBeenCalledWith("minimal");
  });

  it("opens on a real picture: the remembered variant's nearest ancestor while its own isn't drawn", () => {
    const snapshot = withDetails({ preview: { phase: "waiting", position: 1 } });
    renderWorkspace(fakeSource({ ...snapshot, tree: { ...snapshot.tree, current: "minimal" } }));
    expect(screen.getByRole("img", { name: "Your current screen" })).toBeVisible();
  });
});
