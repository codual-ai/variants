import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NO_ANSWER } from "../src/workspace/pending-action.js";
import { fakeSource } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const heading = (name: string) =>
  within(screen.getByRole("heading", { name })).getByRole("button", { description: "Rename" });
const askForm = () => screen.getByRole("form", { name: "Ask for variants" });
const askName = (name: string) => within(askForm()).getByRole("button", { name, description: "Rename" });
const yourAsk = () => screen.getByRole("textbox", { name: "Your ask" });
const box = () => screen.getByRole("textbox", { name: "Variant name" });

/** The workspace with Dark premium on the phone and its name open in the box, selected. */
async function renaming() {
  const rendered = renderWorkspace();
  await rendered.user.click(card("Dark premium"));
  await rendered.user.click(heading("Dark premium"));
  return rendered;
}

describe("renaming a variant", () => {
  it("opens from the keyboard, saves on Enter, once, on one line, and shows it everywhere", async () => {
    const { source, user } = await renaming();
    await user.keyboard("{Escape}{Enter}");
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute("maxlength", "60");
    await user.keyboard("  Cozy   table {Enter}");
    expect(source.rename.mock.calls).toEqual([["paywall", "dark", "Cozy table"]]);
    expect(heading("Cozy table")).toHaveFocus();
    expect(card("Cozy table")).toBeVisible();
    expect(askName("Cozy table")).toBeVisible();
    expect(document.body).not.toHaveTextContent("Dark premium");
  });

  it("changes nothing on Escape or for the same name, and gives the agent's back for an empty one", async () => {
    const { source, user } = await renaming();
    await user.keyboard("Cozy{Escape}{Enter}{Enter}");
    expect(source.rename).not.toHaveBeenCalled();
    expect(heading("Dark premium")).toHaveFocus();
    await user.keyboard("{Enter}   {Enter}");
    expect(source.rename.mock.calls).toEqual([["paywall", "dark", ""]]);
  });

  it("isn't offered for your current screen, or a name the agent hasn't given", async () => {
    const { source, user, publish } = renderWorkspace();
    expect(screen.queryByTitle("Rename")).not.toBeInTheDocument();
    await user.click(card("Dark premium"));
    expect(screen.getAllByTitle("Rename")).toHaveLength(2);
    const { dark: _, ...unnamed } = source.snapshot().details;
    act(() => publish({ ...source.snapshot(), details: unnamed }));
    expect(screen.queryByTitle("Rename")).not.toBeInTheDocument();
  });

  it("keeps shortcuts from firing while typing, and leaves Enter to a word being composed", async () => {
    const { source, user } = await renaming();
    await user.keyboard("s[[]{Meta>}k{/Meta}");
    expect(screen.queryByRole("dialog", { name: "Screens and flows" })).not.toBeInTheDocument();
    act(() => {
      box().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
    });
    expect(box()).toHaveValue("s[]k");
    expect(source.rename).not.toHaveBeenCalled();
  });

  it("saves when clicking away, says why it couldn't be, wherever the phone is, and tries again", async () => {
    const { source, user } = await renaming();
    source.rename.mockResolvedValueOnce({ ok: false, reason: "That variant is gone." });
    await user.keyboard("Cozy");
    await user.click(card("Warm minimal"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "“Cozy” wasn’t saved as Dark premium’s name. That variant is gone.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(source.rename.mock.calls).toEqual(Array(2).fill(["paywall", "dark", "Cozy"]));
    expect(yourAsk()).toHaveFocus();
    expect(card("Cozy")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so plainly when bringing back the agent's name couldn't be saved", async () => {
    const { source, user } = await renaming();
    source.rename.mockResolvedValueOnce({ ok: false, reason: "That variant is gone." });
    await user.keyboard("{Backspace}{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Dark premium couldn’t go back to your agent’s name. That variant is gone.",
    );
  });

  it("saves nothing on reopening a name that wasn't saved, in StrictMode too", async () => {
    const { source, user } = renderWorkspace(fakeSource(), { isStrict: true });
    await user.click(card("Dark premium"));
    await user.click(heading("Dark premium"));
    source.rename.mockResolvedValueOnce({ ok: false, reason: "No." });
    await user.keyboard("Cozy{Enter}");
    await user.click(heading("Dark premium"));
    expect(box()).toHaveValue("Cozy");
    await act(async () => {});
    expect(source.rename).toHaveBeenCalledTimes(1);
  });

  it("saves what was typed when another window or chat takes its name away", async () => {
    const { source, user, publish } = await renaming();
    await user.keyboard("Cozy");
    const opened = source.snapshot();
    await act(async () =>
      publish({ ...opened, screen: "home", tree: { ...opened.tree, current: "original" } }),
    );
    expect(screen.queryByRole("textbox", { name: "Variant name" })).not.toBeInTheDocument();
    expect(source.rename.mock.calls).toEqual([["paywall", "dark", "Cozy"]]);
  });

  it("counts a save that never answers as failed, and keeps what was typed for another go", async () => {
    const { source, user } = await renaming();
    await user.keyboard("Cozy");
    source.rename.mockReturnValueOnce(new Promise(() => {}));
    vi.useFakeTimers();
    act(() => box().blur());
    expect(heading("Cozy")).toHaveAttribute("aria-disabled", "true");
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    vi.useRealTimers();
    expect(screen.getByRole("alert")).toHaveTextContent(NO_ANSWER);
    await user.click(heading("Dark premium"));
    expect(box()).toHaveValue("Cozy");
    source.rename.mockResolvedValueOnce({ ok: false, reason: "No." });
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Keep the old name" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renames from the ask box the variant it names, without sending the ask", async () => {
    const { source, user } = await renaming();
    await user.keyboard("{Escape}");
    await user.type(yourAsk(), "Bolder");
    await user.click(askName("Dark premium"));
    expect(askForm()).toContainElement(box());
    await user.keyboard("Cozy{Enter}");
    expect(source.rename.mock.calls).toEqual([["paywall", "dark", "Cozy"]]);
    expect(askName("Cozy")).toHaveFocus();
    expect(heading("Cozy")).toBeVisible();
    expect(source.ask).not.toHaveBeenCalled();
    expect(yourAsk()).toHaveValue("Bolder");
  });
});
