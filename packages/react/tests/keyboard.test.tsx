import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VariantsWorkspace } from "../src/workspace/variants-workspace.js";
import { fakeSource } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const selector = () => screen.getByRole("button", { name: /^Selector/ });

describe("VariantsWorkspace keyboard", () => {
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

  it("toggles the Selector with S before anything has focus, but not while typing, and Escape leaves it", async () => {
    const user = userEvent.setup();
    render(<VariantsWorkspace source={fakeSource().source} theme="light" onThemeChange={vi.fn()} />);
    await user.keyboard("s");
    expect(selector()).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("{Escape}");
    expect(selector()).toHaveAttribute("aria-pressed", "false");

    await user.click(screen.getByRole("textbox", { name: /ask/i }));
    await user.keyboard("s");
    expect(selector()).toHaveAttribute("aria-pressed", "false");
  });

  it("opens the screen picker with ⌘K before anything has focus", async () => {
    const user = userEvent.setup();
    render(<VariantsWorkspace source={fakeSource().source} theme="light" onThemeChange={vi.fn()} />);
    expect(document.activeElement).toBe(document.body);
    await user.keyboard("{Meta>}k{/Meta}");
    expect(await screen.findByRole("dialog", { name: "Screens and flows" })).toBeVisible();
  });
});
