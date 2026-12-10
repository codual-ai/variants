import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VariantsWorkspace } from "../src/workspace/variants-workspace.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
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

  it("names only screens in the picker when the app has no flows", async () => {
    const user = userEvent.setup();
    const snapshot = acmeSnapshot();
    const screensOnly = {
      ...snapshot,
      project: {
        ...snapshot.project,
        screens: snapshot.project.screens.filter((each) => each.kind === "screen"),
      },
    };
    render(
      <VariantsWorkspace source={fakeSource(screensOnly).source} theme="light" onThemeChange={vi.fn()} />,
    );
    await user.keyboard("{Meta>}k{/Meta}");
    const picker = await screen.findByRole("dialog", { name: "Screens" });
    expect(within(picker).getByRole("combobox", { name: "Search screens" })).toBeVisible();
    expect(within(picker).queryByText("Flows open in Flow mode")).not.toBeInTheDocument();
  });

  it("leaves ⌘K to another part of the page, and to a key press something else already handled", async () => {
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="Host editor" />
        <VariantsWorkspace source={fakeSource().source} theme="light" onThemeChange={vi.fn()} />
      </>,
    );
    await user.click(screen.getByRole("textbox", { name: "Host editor" }));
    await user.keyboard("{Meta>}k{/Meta}");
    expect(screen.queryByRole("dialog", { name: "Screens and flows" })).not.toBeInTheDocument();

    await user.click(document.body);
    const handled = (event: KeyboardEvent) => event.preventDefault();
    window.addEventListener("keydown", handled, true);
    await user.keyboard("{Meta>}k{/Meta}");
    window.removeEventListener("keydown", handled, true);
    expect(screen.queryByRole("dialog", { name: "Screens and flows" })).not.toBeInTheDocument();
  });
});
