import { fireEvent, render, screen, within } from "@testing-library/react";
import { type UserEvent, userEvent } from "@testing-library/user-event";
import { vi } from "vitest";
import { VariantsWorkspace } from "../../src/workspace/variants-workspace.js";
import { fakeSource } from "./acme.js";

/** The workspace over a fake source, with a user to drive it. */
export function renderWorkspace(source = fakeSource()) {
  render(<VariantsWorkspace source={source.source} theme="light" onThemeChange={vi.fn()} />);
  return { ...source, user: userEvent.setup() };
}

/** The phone, with the bar above it. */
export const preview = () => screen.getByRole("region", { name: "Preview" });

const findCard = (name: string) =>
  within(screen.getByRole("list", { name: "Round variants" })).queryByRole("button", {
    name: new RegExp(`^[^,]+, ${name},`),
  });

/**
 * A variant's card, by its name, which follows its round: "Round 1, Dark premium, 1 of 2". Selects its round first
 * when another is selected, as someone looking for it would, which puts that round on the phone.
 */
export function card(name: string): HTMLElement {
  for (const row of [null, ...screen.queryAllByRole("treeitem").reverse()]) {
    if (row !== null) fireEvent.click(row);
    const found = findCard(name);
    if (found !== null) return found;
  }
  throw new Error(`No round has a card for ${name}.`);
}

/** Shows a variant on the phone and continues from it, so the next ask grows from it. */
export async function continueFrom(user: UserEvent, name: string) {
  await user.click(card(name));
  await user.click(within(preview()).getByRole("button", { name: "Continue" }));
}

/** Picks an item of the variants header's ⋯ menu. */
export async function pickTreeOption(user: UserEvent, role: "menuitem" | "menuitemcheckbox", name: string) {
  await user.click(screen.getByRole("button", { name: "Tree options" }));
  await user.click(screen.getByRole(role, { name }));
}
