import { fireEvent, render, screen, within } from "@testing-library/react";
import { type UserEvent, userEvent } from "@testing-library/user-event";
import { StrictMode } from "react";
import { vi } from "vitest";
import { VariantsWorkspace } from "../../src/workspace/variants-workspace.js";
import { fakeSource } from "./acme.js";

/** The workspace over a fake source, with a user to drive it; `isStrict` runs it in React's StrictMode. */
export function renderWorkspace(source = fakeSource(), { isStrict = false } = {}) {
  const workspace = <VariantsWorkspace source={source.source} theme="light" onThemeChange={vi.fn()} />;
  render(isStrict ? <StrictMode>{workspace}</StrictMode> : workspace);
  return { ...source, user: userEvent.setup() };
}

/** The phone, with the bar above it. */
export const preview = () => screen.getByRole("region", { name: "Preview" });
/** "3 versions" in the round's title, while the design on the phone has some; `null` otherwise. */
export const versionsButton = () => screen.queryByRole("button", { name: /^\d+ versions?$/ });
/** A version's card, by its name, or "Original", once "3 versions" shows them; each version's starts "v1 · ". */
export const versionCard = (name: string) =>
  within(screen.getByRole("list", { name: /^Versions of / })).getByRole("button", {
    name: new RegExp(`, (v\\d+ · )?${name}, \\d`),
  });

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

/** Picks an item of the variants header's ⋯ menu. */
export async function pickTreeOption(user: UserEvent, role: "menuitem" | "menuitemcheckbox", name: string) {
  await user.click(screen.getByRole("button", { name: "Tree options" }));
  await user.click(screen.getByRole(role, { name }));
}
