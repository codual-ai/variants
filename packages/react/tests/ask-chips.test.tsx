import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { lockChip, scopeChip } from "./helpers/ask-chips.js";
import { card, renderWorkspace } from "./helpers/render.js";

const NOTHING_LOCKED = { concept: false, layout: false, look: false, text: false, journey: false };

const box = () => screen.getByRole("textbox", { name: "Your ask" });
const settings = () => screen.getByRole("dialog", { name: "Locked" });
const selectPlans = async (user: UserEvent) => {
  await user.click(screen.getByRole("button", { name: /^Selector/ }));
  await user.click(screen.getByRole("button", { name: "Select Plans" }));
};

describe("the scope chip", () => {
  it("names the selected section and goes back to the whole screen", async () => {
    const { user } = renderWorkspace();
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);

    await selectPlans(user);
    expect(scopeChip()).toHaveTextContent(/^Changes: Plans$/);

    await user.click(screen.getByRole("button", { name: "Back to the whole screen" }));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
    expect(box()).toHaveFocus();
  });

  it("selects the section on the phone only while the chip names it", async () => {
    const { user } = renderWorkspace();
    await selectPlans(user);
    expect(screen.getByRole("button", { name: "Deselect Plans" })).toBeVisible();
    await user.click(card("Dark premium"));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
    expect(screen.queryByRole("button", { name: "Deselect Plans" })).not.toBeInTheDocument();
  });

  it("goes back to the whole screen for a starter ask, and asks about a section selected after", async () => {
    const { source, user } = renderWorkspace();
    await selectPlans(user);
    await user.click(screen.getByRole("button", { name: "Try new colors & type" }));
    expect(scopeChip()).toHaveTextContent(/^Changes: Whole screen$/);
    expect(screen.queryByRole("button", { name: "Deselect Plans" })).not.toBeInTheDocument();

    await selectPlans(user);
    expect(scopeChip()).toHaveTextContent(/^Changes: Plans$/);
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ selection: { kind: "part", screen: "paywall", part: "plans" } }),
    );
  });
});

describe("the lock chip", () => {
  it("counts and names what's locked, and opens the settings from the keyboard", async () => {
    const { source, user } = renderWorkspace();
    expect(lockChip()).toHaveAccessibleName("3 locked: Layout, Text, User journey");

    lockChip().focus();
    await user.keyboard("{Enter}");
    expect(lockChip()).toHaveAttribute("aria-expanded", "true");
    await user.click(within(settings()).getByRole("switch", { name: "Text" }));
    expect(source.fix).toHaveBeenLastCalledWith("text", false);
    expect(lockChip()).toHaveAccessibleName("2 locked: Layout, User journey");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Locked" })).not.toBeInTheDocument();
    expect(lockChip()).toHaveFocus();
  });

  it("says when nothing is locked", () => {
    renderWorkspace(fakeSource({ ...acmeSnapshot(), fixed: NOTHING_LOCKED }));
    expect(lockChip()).toHaveAccessibleName("Nothing locked");
  });

  it("opens and closes its settings with no console warning", async () => {
    const warn = vi.spyOn(console, "warn");
    const { user } = renderWorkspace();
    await user.hover(lockChip());
    await user.click(lockChip());
    await user.keyboard("{Escape}");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("shows a starter ask's own locks, and what every other ask locks in the settings", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Try different layouts" }));
    expect(lockChip()).toHaveAccessibleName("3 locked: Colors & type, Text, User journey");

    await user.click(lockChip());
    expect(within(settings()).getByRole("switch", { name: "Layout" })).toBeChecked();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Remove Try different layouts" }));
    expect(lockChip()).toHaveAccessibleName("3 locked: Layout, Text, User journey");
    expect(source.fix).not.toHaveBeenCalled();
  });

  it("steps the Selector aside when used", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(lockChip());
    expect(screen.getByRole("button", { name: /^Selector/ })).toHaveAttribute("aria-pressed", "false");
    expect(settings()).toBeVisible();
  });

  it("keeps a selected section when Escape closes the settings", async () => {
    const { user } = renderWorkspace();
    await selectPlans(user);
    await user.click(lockChip());
    expect(settings()).toBeVisible();
    await user.keyboard("{Escape}");
    expect(scopeChip()).toHaveTextContent(/^Changes: Plans$/);
  });
});
