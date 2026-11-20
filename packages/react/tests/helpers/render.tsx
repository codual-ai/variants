import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { vi } from "vitest";
import { VarianceWorkspace } from "../../src/workspace/variance-workspace.js";
import { fakeSource } from "./acme.js";

/** The workspace over a fake source, with a user to drive it. */
export function renderWorkspace(source = fakeSource()) {
  render(<VarianceWorkspace source={source.source} theme="light" onThemeChange={vi.fn()} />);
  return { ...source, user: userEvent.setup() };
}

/** A variant's card in the tree, by the start of its name. */
export const card = (name: string) =>
  within(screen.getByRole("list", { name: "Variants tree" })).getByRole("button", {
    name: new RegExp(`^${name}`),
  });
