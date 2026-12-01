import { render, screen, within } from "@testing-library/react";
import { type UserEvent, userEvent } from "@testing-library/user-event";
import { vi } from "vitest";
import { VariantsWorkspace } from "../../src/workspace/variants-workspace.js";
import { fakeSource } from "./acme.js";

/** The workspace over a fake source, with a user to drive it. */
export function renderWorkspace(source = fakeSource()) {
  render(<VariantsWorkspace source={source.source} theme="light" onThemeChange={vi.fn()} />);
  return { ...source, user: userEvent.setup() };
}

/** A variant's card in the selected round, by its name, which follows its round: "Round 1, Dark premium, 1 of 2". */
export const card = (name: string) =>
  within(screen.getByRole("list", { name: "Round variants" })).getByRole("button", {
    name: new RegExp(`^[^,]+, ${name},`),
  });

/** Shows a variant on the phone and continues from it, so the next ask grows from it. */
export async function continueFrom(user: UserEvent, name: string) {
  await user.click(card(name));
  await user.click(
    within(screen.getByRole("complementary", { name: "Details" })).getByRole("button", { name: "Continue" }),
  );
}

/** Picks an item of the variants header's ⋯ menu. */
export async function pickTreeOption(user: UserEvent, role: "menuitem" | "menuitemcheckbox", name: string) {
  await user.click(screen.getByRole("button", { name: "Tree options" }));
  await user.click(screen.getByRole(role, { name }));
}
