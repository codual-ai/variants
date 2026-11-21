import { act, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VarianceWorkspace } from "../src/workspace/variance-workspace.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const selector = () => screen.getByRole("button", { name: /^Selector/ });

describe("VarianceWorkspace keyboard", () => {
  it("moves the preview and the focus together with the arrow keys in the tree", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(card("Dark premium")).toHaveAttribute("tabindex", "0");
    expect(card("Warm minimal")).toHaveAttribute("tabindex", "-1");

    await user.keyboard("{ArrowRight}");
    expect(card("Warm minimal")).toHaveAttribute("aria-pressed", "true");
    expect(card("Warm minimal")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(card("Dark premium")).toHaveFocus();
  });

  it("toggles the Selector with S only while focus is inside the workspace, and Escape leaves it", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Outside</button>
        <VarianceWorkspace source={fakeSource().source} theme="light" onThemeChange={vi.fn()} />
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Outside" }));
    await user.keyboard("s");
    expect(selector()).toHaveAttribute("aria-pressed", "false");

    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    await user.keyboard("{Escape}");
    await user.keyboard("s");
    expect(selector()).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("{Escape}");
    expect(selector()).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps focus on an ask's header as it folds and unfolds", async () => {
    const { user } = renderWorkspace();
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    const header = within(entry).getByRole("button", { name: /^Same layout, new looks/ });
    await user.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(header).toHaveFocus();
    expect(header).toHaveTextContent("Same layout, new looks· 2 variants · 41s");
    await user.keyboard("{Enter}");
    expect(header).toHaveAttribute("aria-expanded", "true");
  });

  it("opens the variants tree as a drawer from the top bar, and closes it with Escape", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Variants" }));
    const drawer = screen.getByRole("dialog", { name: "Variants" });
    expect(within(drawer).getByRole("list", { name: "Variants tree" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Variants" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Variants" })).toHaveFocus();
  });

  it("closes the variants drawer with its close button", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Variants" }));
    const drawer = screen.getByRole("dialog", { name: "Variants" });
    await user.click(within(drawer).getByRole("button", { name: "Close variants" }));
    expect(screen.queryByRole("dialog", { name: "Variants" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Variants" })).toHaveFocus();
  });

  it("keeps a folded ask folded when a newer ask arrives", async () => {
    const { publish, user } = renderWorkspace();
    const header = () =>
      within(screen.getByRole("region", { name: "Same layout, new looks" })).getByRole("button", {
        name: /^Same layout, new looks/,
      });
    await user.click(header());
    const before = acmeSnapshot();
    const newer = { ...before.asks[0]!, id: "r2", text: "Bolder", variants: [] };
    act(() => publish({ ...before, asks: [...before.asks, newer] }));
    expect(header()).toHaveAttribute("aria-expanded", "false");
  });
});
