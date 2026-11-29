import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const keepLine = () => screen.getByRole("button", { name: /^Changing:/ });

describe("VariantsWorkspace", () => {
  it("tells the workspace which variant it shows, and what Fixed holds", async () => {
    const { source, user, publish } = renderWorkspace();
    expect(source.view).toHaveBeenLastCalledWith("paywall", "original");
    act(() => publish({ ...acmeSnapshot(), screen: "home" }));
    expect(source.view).toHaveBeenLastCalledWith("home", "original");
    act(() => publish(acmeSnapshot()));
    await user.click(card("Dark premium"));
    expect(source.view).toHaveBeenLastCalledWith("paywall", "dark");

    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    await user.click(screen.getByRole("switch", { name: /^Text/ }));
    expect(source.fix).toHaveBeenLastCalledWith("text", false);
  });

  it("explores by default, and Refine asks for one change to the variant shown, without a count", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    const box = screen.getByRole("textbox", { name: "Your ask" });
    expect(box).toHaveAttribute("placeholder", "Ask for variants from “Dark premium”…");
    expect(screen.getByRole("button", { name: "Variants per ask: 3" })).toHaveTextContent("Variants:3");

    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(box).toHaveAttribute("placeholder", "Describe a change to “Dark premium”…");
    expect(screen.queryByRole("button", { name: /^Variants per ask/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();

    await user.type(box, "Bigger price");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Bigger price", mode: "refine", from: "dark" }),
    );
    expect(source.ask.mock.calls[0]?.[0]).not.toHaveProperty("count");
  });

  it("asks for as many variants as the count menu says", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Variants per ask: 3" }));
    await user.click(screen.getByRole("menuitemradio", { name: "5 variants" }));
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Bolder", mode: "explore", count: 5 }),
    );
  });

  it("explores one new direction when the count menu says 1", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Variants per ask: 3" }));
    await user.click(screen.getByRole("menuitemradio", { name: "1 variant" }));
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Bolder", mode: "explore", count: 1 }),
    );
  });

  it("keeps the last round's aspects, and Fixed's switches change what an ask may change", async () => {
    const { user } = renderWorkspace();
    expect(keepLine()).toHaveAccessibleName("Changing: Design direction, Colors & type. Change what’s fixed");

    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    const text = screen.getByRole("switch", { name: /^Text/ });
    expect(text).toBeChecked();
    await user.click(text);
    expect(keepLine()).toHaveAccessibleName(
      "Changing: Design direction, Colors & type, Text. Change what’s fixed",
    );

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Fixed" })).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Fixed: Layout, User journey" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveTextContent("Fixed· 2");
  });

  it("asks about the whole screen with what was typed", async () => {
    const { source, user } = renderWorkspace();
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Warmer colors{Enter}");
    expect(source.ask).toHaveBeenCalledWith({
      text: "Warmer colors",
      mode: "explore",
      count: 3,
      quickAsk: null,
      from: "original",
      selection: { kind: "screen", screen: "paywall" },
      keep: { concept: false, layout: true, look: false, text: true, journey: true },
    });
  });

  it("asks about a part picked with the Selector, keeping the rest of the screen", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    expect(keepLine()).toHaveAccessibleName("Changing: Plans. Change what’s fixed");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Make the plans simpler");
    await user.dblClick(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledOnce();
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Make the plans simpler",
        selection: { kind: "part", screen: "paywall", part: "plans" },
      }),
    );
  });

  it("shows one hint to select a part while the Selector is on, instead of the whole screen", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    const composer = screen.getByRole("form", { name: /ask/i });
    expect(composer).toHaveTextContent("Select a section");
    expect(within(composer).queryByRole("button", { name: /select/i })).not.toBeInTheDocument();
    expect(composer).not.toHaveTextContent("Whole screen");
    expect(keepLine().parentElement).toHaveTextContent(/^Select a section·Changing:/);
  });

  it("says what an ask covers on the line under the box, beside what it changes", () => {
    renderWorkspace();
    expect(keepLine().parentElement).toHaveTextContent(
      "Whole screen·Changing: Design direction, Colors & type. Change what’s fixed",
    );
  });

  it("lets a long section name shrink on the line under the box, keeping its ×", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    const clear = screen.getByRole("button", { name: "Back to the whole screen" });
    expect(clear).toHaveClass("shrink-0");
    expect(clear.parentElement).toHaveClass("min-w-0", "max-w-1/2");
    expect(clear.parentElement).not.toHaveClass("shrink-0");
  });

  it("cuts a long branch name short inside the Current card, with the full name on hover", () => {
    renderWorkspace();
    const tree = screen.getByRole("complementary", { name: "Variants" });
    const branch = within(tree).getByTitle("variants/original");
    expect(branch).toHaveClass("truncate");
    expect(branch.parentElement).toHaveClass("min-w-0");
  });

  it("deselects a part from its label on the phone, by clicking it again, or with the scope chip's ×", async () => {
    const { user } = renderWorkspace();
    const whole = "Changing: Design direction, Colors & type. Change what’s fixed";
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    expect(keepLine()).toHaveAccessibleName(whole);

    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: "Back to the whole screen" }));
    expect(keepLine()).toHaveAccessibleName(whole);

    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: "Deselect Plans" }));
    expect(keepLine()).toHaveAccessibleName(whole);
  });

  it("previews a variant from the tree", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(card("Dark premium")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Dark premium on iOS" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Variant on the phone" })).toHaveTextContent(
      "Round 1 · from Current",
    );
  });

  it("uses a variant and confirms once the agent has put it in the code", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: "Use this one" }));
    expect(source.use).toHaveBeenCalledWith("dark");

    act(() => publish({ ...acmeSnapshot(), used: { variant: "dark", diffUrl: "#diff" } }));
    expect(screen.getByRole("status")).toHaveTextContent("Dark premium is now in your code");
    expect(screen.getByRole("link", { name: "See changes" })).toHaveAttribute("href", "#diff");
  });

  it("lists each finished variant as a line that previews it, with what stayed fixed", async () => {
    const { user } = renderWorkspace();
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    const line = within(entry).getByRole("button", { name: /^Dark premium: near-black with gold accents/ });
    await user.click(line);
    expect(line).toHaveAttribute("aria-pressed", "true");
    expect(card("Dark premium")).toHaveAttribute("aria-pressed", "true");
    expect(entry).toHaveTextContent("Kept your layout, text and journey");
  });

  it("loads an ask saved before replacements with nothing about the variant that failed", () => {
    renderWorkspace();
    expect(document.body).not.toHaveTextContent(/skip|tries|worked out/i);
    expect(screen.queryByRole("button", { name: "Use this one" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Fresh sage/ })).not.toBeInTheDocument();
  });

  it("falls back to the current variant when the previewed one is later skipped", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(screen.getByRole("button", { name: "Use this one" })).toBeEnabled();
    const skipped = acmeSnapshot();
    const tree = {
      ...skipped.tree,
      variants: skipped.tree.variants.map((each) =>
        each.id === "dark"
          ? variant("dark", "original", { state: "failed", reason: "It didn’t build." })
          : each,
      ),
    };
    act(() => publish({ ...skipped, tree }));
    expect(screen.queryByRole("region", { name: "Variant on the phone" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Dark premium/ })).not.toBeInTheDocument();
  });

  it("sends a quick ask's Fixed preset, picking the variant it grows from", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: "More like this" }));
    expect(source.pick).toHaveBeenCalledWith("dark");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "More like this",
        quickAsk: "new-designs",
        from: "dark",
        keep: { concept: true, layout: false, look: false, text: true, journey: true },
      }),
    );
  });

  it("starts from a suggestion chip, with what stays fixed for it", async () => {
    const empty = acmeSnapshot();
    const { source, user } = renderWorkspace(
      fakeSource({ ...empty, tree: { ...empty.tree, variants: empty.tree.variants.slice(0, 1) }, asks: [] }),
    );
    expect(screen.getByText(/Your coding agent makes 3/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try new colors & type" }));
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Try new colors & type",
        mode: "explore",
        count: 3,
        keep: { concept: false, layout: true, look: false, text: true, journey: true },
      }),
    );
  });

  it("offers the open screen's own suggestions", () => {
    const empty = acmeSnapshot();
    renderWorkspace(
      fakeSource({ ...empty, tree: { ...empty.tree, variants: empty.tree.variants.slice(0, 1) }, asks: [] }),
    );
    expect(screen.getAllByRole("button", { name: /stand out|different layouts|new colors/ })).toHaveLength(3);
  });

  it("lists the parts only the code locates, and selects one", async () => {
    const snapshot = acmeSnapshot();
    const listed = { id: "header", label: "Header", rect: null };
    const original = snapshot.details.original!;
    const ios = { ...original.screens.ios![0]!, regions: [listed] };
    const { source, user } = renderWorkspace(
      fakeSource({
        ...snapshot,
        details: { ...snapshot.details, original: { ...original, screens: { ios: [ios] } } },
      }),
    );
    await user.click(screen.getByRole("button", { name: "Selector" }));
    const sections = screen.getByRole("list", { name: "Sections" });
    await user.click(within(sections).getByRole("button", { name: "Select Header" }));
    expect(screen.getByRole("button", { name: "Deselect Header" })).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ selection: { kind: "part", screen: "paywall", part: "header" } }),
    );
  });

  it("says why the last action failed", () => {
    renderWorkspace(fakeSource({ ...acmeSnapshot(), error: "Commit or stash your changes first." }));
    expect(screen.getByRole("alert")).toHaveTextContent("Commit or stash your changes first.");
  });

  it("opens a screen or flow from ⌘K, searching by name", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("textbox", { name: "Your ask" }));
    await user.keyboard("{Meta>}k{/Meta}");
    const search = screen.getByRole("combobox", { name: "Search screens and flows" });
    expect(search).toHaveFocus();
    await user.type(search, "onbo{Enter}");
    expect(source.open).toHaveBeenCalledWith("onboarding");
    expect(screen.getByRole("radio", { name: "Flow" })).toBeChecked();
  });

  it("switches platform from the menu, which shows each platform's render state", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Warm minimal"));
    await user.click(screen.getByRole("button", { name: "Platform: iOS, Ready" }));
    const android = screen.getByRole("menuitemradio", { name: /Android/ });
    expect(android).toHaveTextContent("On the way");
    await user.click(android);
    expect(screen.getByRole("img", { name: "Warm minimal on Android" })).toBeVisible();
    expect(screen.getByText(/real preview on the way/)).toBeVisible();
  });
});
