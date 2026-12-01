import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionOutcome } from "../src/types.js";
import { NO_ANSWER } from "../src/workspace/pending-action.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { card, continueFrom, renderWorkspace } from "./helpers/render.js";

const changingLine = () =>
  within(screen.getByRole("form", { name: "Ask for variants" }))
    .getByText("Changes:")
    .closest("p");
const WHOLE_SCREEN = /^Changes: Whole screen\s*Stays the same: Layout, Text, User journey$/;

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

  it("explores by default, and Refine asks for one change to the base, without a count", async () => {
    const { source, user } = renderWorkspace();
    const form = screen.getByRole("form", { name: "Ask for variants" });
    expect(form).toHaveTextContent("Explore from your current screen");
    expect(screen.getByRole("radio", { name: "Refine" })).toBeDisabled();
    await continueFrom(user, "Dark premium");
    const box = screen.getByRole("textbox", { name: "Your ask" });
    expect(form).toHaveTextContent("Explore from Dark premium·3 variants");
    expect(screen.getByRole("button", { name: "Variants per ask: 3" })).toHaveTextContent("3 variants");

    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(form).toHaveTextContent("Refine Dark premium");
    expect(box).toHaveAttribute("placeholder", "What should change?");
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
    expect(changingLine()).toHaveTextContent(WHOLE_SCREEN);

    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    const text = screen.getByRole("switch", { name: /^Text/ });
    expect(text).toBeChecked();
    await user.click(text);
    expect(changingLine()).toHaveTextContent(
      /^Changes: Whole screen\s*Stays the same: Layout, User journey$/,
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
    expect(changingLine()).toHaveTextContent(/^Changes: Plans\s*Stays the same: Layout, Text, User journey$/);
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
    expect(changingLine()).toHaveTextContent(/^Changes: Select a section\s*Stays the same:/);
  });

  it("says what an ask changes and what stays fixed in plain words, and opens Fixed from there", async () => {
    const nothingFixed = { concept: false, layout: false, look: false, text: false, journey: false };
    const { user } = renderWorkspace(fakeSource({ ...acmeSnapshot(), fixed: nothingFixed }));
    expect(changingLine()).toHaveTextContent(/^Changes: Whole screen$/);
    const changeFixed = screen.getByRole("button", { name: "Change what’s fixed" });
    expect(changeFixed).toHaveAccessibleDescription("Changes: Whole screen");
    await user.hover(changeFixed);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Changes: Whole screen. Change what’s fixed.",
    );
    await user.click(changeFixed);
    expect(screen.getByRole("dialog", { name: "Fixed" })).toBeVisible();
  });

  it("lets a long section name shrink on the line under the box, keeping its ×", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    const clear = screen.getByRole("button", { name: "Back to the whole screen" });
    expect(clear).toHaveClass("shrink-0");
    expect(clear.parentElement).toHaveClass("min-w-0");
    expect(clear.previousElementSibling).toHaveClass("truncate");
  });

  it("cuts a long branch name short inside the Current card, with the full name on hover", () => {
    renderWorkspace();
    const tree = screen.getByRole("complementary", { name: "Variants" });
    const branch = within(within(tree).getByRole("tree")).getByTitle("variants/original");
    expect(branch).toHaveClass("truncate");
    expect(branch.parentElement).toHaveClass("min-w-0");
  });

  it("deselects a part from its label on the phone, by clicking it again, or with the scope chip's ×", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    expect(changingLine()).toHaveTextContent(WHOLE_SCREEN);

    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: "Back to the whole screen" }));
    expect(changingLine()).toHaveTextContent(WHOLE_SCREEN);

    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: "Deselect Plans" }));
    expect(changingLine()).toHaveTextContent(WHOLE_SCREEN);
  });

  it("previews a variant from the tree", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(card("Dark premium")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Dark premium" })).toBeVisible();
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(within(details).getByRole("heading", { name: "Dark premium" })).toBeVisible();
    expect(details).toHaveTextContent("Round 1");
  });

  it("uses a variant once, however often it's clicked, and confirms once it's in the code", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    const details = screen.getByRole("complementary", { name: "Details" });
    const use = within(details).getByRole("button", { name: "Apply to code" });
    await user.dblClick(use);
    expect(source.use).toHaveBeenCalledTimes(1);
    expect(source.use).toHaveBeenCalledWith("dark");
    expect(within(details).getByRole("button", { name: "Applying…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    act(() =>
      publish({ ...acmeSnapshot(), used: { variant: "dark", diffUrl: "#diff", files: 3, canUndo: true } }),
    );
    expect(within(details).getByRole("status")).toHaveTextContent(
      "Dark premium is now in your code · 3 files",
    );
    expect(within(details).getByRole("link", { name: "See changes" })).toHaveAttribute("href", "#diff");
    await user.click(within(details).getByRole("button", { name: "Undo" }));
    expect(source.undoUse).toHaveBeenCalledWith("dark");
  });

  it("says why Apply to code failed, in Details", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    const details = screen.getByRole("complementary", { name: "Details" });
    await user.click(within(details).getByRole("button", { name: "Apply to code" }));
    const why =
      "You have uncommitted changes to Paywall.tsx. Commit or stash them, then use this variant again.";
    act(() => publish({ ...acmeSnapshot(), error: why }));
    expect(within(details).getByRole("alert")).toHaveTextContent(why);
    expect(within(details).getByRole("button", { name: "Apply to code" })).not.toHaveAttribute(
      "aria-disabled",
    );
  });

  it("never blames Apply to code for an error that was showing before it was clicked", async () => {
    const earlier = "The last search failed.";
    const { publish, user } = renderWorkspace(fakeSource({ ...acmeSnapshot(), error: earlier }));
    await user.click(card("Dark premium"));
    const details = screen.getByRole("complementary", { name: "Details" });
    await user.click(within(details).getByRole("button", { name: "Apply to code" }));
    act(() => publish({ ...acmeSnapshot(), error: earlier }));
    // The error stays the ask box's, never the Apply to code's.
    expect(within(details).getAllByRole("alert")).toEqual([
      within(screen.getByRole("form", { name: "Ask for variants" })).getByRole("alert"),
    ]);
    expect(within(details).getByRole("button", { name: "Applying…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("shows the same refusal again when Apply to code is refused a second time", async () => {
    const why = "You have uncommitted changes to Paywall.tsx.";
    const { publish, user } = renderWorkspace(fakeSource({ ...acmeSnapshot(), error: why }));
    await user.click(card("Dark premium"));
    const details = screen.getByRole("complementary", { name: "Details" });
    await user.click(within(details).getByRole("button", { name: "Apply to code" }));
    act(() => publish({ ...acmeSnapshot(), error: null }));
    act(() => publish({ ...acmeSnapshot(), error: why }));
    expect(within(details).getByRole("alert")).toHaveTextContent(why);
  });

  it("steps through the round's variants from Details, or with [ and ]", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(details).toHaveTextContent("1 of 2");
    expect(within(details).getByRole("button", { name: "Previous variant" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(within(details).getByRole("button", { name: "Next variant" }));
    expect(card("Warm minimal")).toHaveAttribute("aria-pressed", "true");
    expect(details).toHaveTextContent("2 of 2");
    await user.keyboard("[[");
    expect(card("Dark premium")).toHaveAttribute("aria-pressed", "true");
  });

  it("draws a variant's preview again from its options", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: "Variant options" }));
    await user.click(screen.getByRole("menuitem", { name: "Redraw preview" }));
    expect(source.retryPreview).toHaveBeenCalledWith("dark");
  });

  it("waits for the real preview before Apply to code, saying why", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Warm minimal"));
    await user.click(screen.getByRole("button", { name: "Platform: iOS, Ready" }));
    await user.click(screen.getByRole("menuitemradio", { name: /Android/ }));
    const use = within(screen.getByRole("complementary", { name: "Details" })).getByRole("button", {
      name: "Apply to code",
    });
    expect(use).toHaveAttribute("aria-disabled", "true");
    await user.hover(use);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Wait for the preview to apply it");
    await user.click(use);
    expect(source.use).not.toHaveBeenCalled();
  });

  it("loads an ask saved before replacements with nothing about the variant that failed", () => {
    renderWorkspace();
    expect(document.body).not.toHaveTextContent(/skip|tries|worked out/i);
    expect(screen.queryByRole("button", { name: "Apply to code" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Fresh sage/ })).not.toBeInTheDocument();
  });

  it("falls back to the current variant when the previewed one is later skipped", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(screen.getByRole("button", { name: "Apply to code" })).not.toHaveAttribute("aria-disabled");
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
    expect(screen.queryByRole("button", { name: "Apply to code" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Dark premium/ })).not.toBeInTheDocument();
  });

  it("fills the box from a quick ask, then sends its Fixed preset from the base", async () => {
    const { source, user } = renderWorkspace();
    await continueFrom(user, "Dark premium");
    await user.click(screen.getByRole("button", { name: "More like this" }));
    expect(source.ask).not.toHaveBeenCalled();
    const box = screen.getByRole("textbox", { name: "Your ask" });
    expect(box).toHaveFocus();
    expect(box).toHaveValue("");
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent(
      "Stays the same: Design direction, Text, User journey",
    );
    await user.keyboard("{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(1);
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
    expect(source.ask).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Try new colors & type",
        mode: "explore",
        count: 3,
        keep: { concept: false, layout: true, look: false, text: true, journey: true },
      }),
    );
  });

  it("before the first ask, asks what to try on the screen and says where variants appear", () => {
    const empty = acmeSnapshot();
    renderWorkspace(
      fakeSource({ ...empty, tree: { ...empty.tree, variants: empty.tree.variants.slice(0, 1) }, asks: [] }),
    );
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(within(details).getByRole("heading", { name: "Your current screen" })).toBeVisible();
    expect(details).toHaveTextContent("What should we try on Paywall?");
    const tree = screen.getByRole("complementary", { name: "Variants" });
    expect(within(tree).getByRole("heading", { name: "No variants yet" })).toBeVisible();
    expect(tree).toHaveTextContent("Your first ask");
    expect(tree).toHaveTextContent(
      "Ask on the left, and 3 variants appear here, each on its own branch. Click one to preview it.",
    );
    expect(
      within(tree)
        .getAllByText(/^Variant \d$/)
        .map((slot) => slot.textContent),
    ).toEqual(["Variant 1", "Variant 2", "Variant 3"]);
  });

  it("shows the details of what the phone shows, with no list of rounds", async () => {
    const { user } = renderWorkspace();
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(within(details).getByRole("heading", { name: "Your current screen" })).toBeVisible();
    await user.click(card("Dark premium"));
    expect(within(details).getByRole("heading", { name: "Dark premium" })).toBeVisible();
    expect(within(details).getByRole("region", { name: "Round 1 ask" })).toHaveTextContent("More like this");
    expect(details).toHaveTextContent("from Current");
    expect(details).toHaveTextContent("near-black with gold accents");
    expect(details).toHaveTextContent("Kept your layout, text and journey");
    expect(within(details).queryByRole("button", { name: /^Round/ })).not.toBeInTheDocument();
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
    const listed = { id: "header", label: "Header", rect: null, inCode: true };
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
  });

  it("hides the Screen / Flow toggle until asks can cover a flow", () => {
    renderWorkspace();
    expect(screen.queryByRole("group", { name: "Screen or flow" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Flow" })).not.toBeInTheDocument();
  });

  it("asks about one screen even from a flow suggestion, while asks can't cover a flow", async () => {
    const snapshot = acmeSnapshot();
    const original = snapshot.details.original!;
    const first = original.screens.ios![0]!;
    const twoScreens = { ...original, screens: { ios: [first, { ...first, id: "checkout" }] } };
    const journeys = { text: "Try new journeys", fixed: snapshot.fixed, mode: "flow" as const };
    const { source, user } = renderWorkspace(
      fakeSource({
        ...snapshot,
        tree: { ...snapshot.tree, variants: snapshot.tree.variants.slice(0, 1) },
        asks: [],
        details: { ...snapshot.details, original: twoScreens },
        suggestions: [journeys],
      }),
    );
    await user.click(screen.getByRole("button", { name: "Try new journeys" }));
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ selection: { kind: "screen", screen: first.id } }),
    );
  });

  it("shows your current screen in Details with no chips, and nothing above the phone", () => {
    renderWorkspace();
    const details = screen.getByRole("complementary", { name: "Details" });
    expect(within(details).getByRole("heading", { name: "Your current screen" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Continu|Apply to code/ })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Preview" })).queryByRole("heading"),
    ).not.toBeInTheDocument();
  });

  it("names what the phone shows without repeating the platform", async () => {
    const { user } = renderWorkspace();
    expect(screen.getByRole("img", { name: "Your current screen" })).toBeVisible();
    await user.click(card("Dark premium"));
    expect(screen.getByRole("img", { name: "Dark premium" })).toBeVisible();
  });

  it("switches platform from the menu, which shows each platform's render state", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Warm minimal"));
    await user.click(screen.getByRole("button", { name: "Platform: iOS, Ready" }));
    const android = screen.getByRole("menuitemradio", { name: /Android/ });
    expect(android).toHaveTextContent("On the way");
    await user.click(android);
    expect(screen.getByRole("img", { name: "Warm minimal" })).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "Preview" })).getByText("Preview in line"),
    ).toBeVisible();
  });
});

describe("an action that never shows", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const details = () => screen.getByRole("complementary", { name: "Details" });

  it("says why Apply to code was refused, from the source's own answer", async () => {
    const source = fakeSource();
    source.source.use.mockResolvedValue({ ok: false, reason: "Commit or stash them first." });
    renderWorkspace(source);
    fireEvent.click(card("Dark premium"));
    fireEvent.click(within(details()).getByRole("button", { name: "Apply to code" }));
    expect(await within(details()).findByRole("alert")).toHaveTextContent("Commit or stash them first.");
    expect(within(details()).getByRole("button", { name: "Apply to code" })).not.toHaveAttribute(
      "aria-disabled",
    );
  });

  it("ends as failed once it has waited too long, so the page never stays busy", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const source = fakeSource();
    source.source.use.mockReturnValue(new Promise(() => {}));
    renderWorkspace(source);
    fireEvent.click(card("Dark premium"));
    fireEvent.click(within(details()).getByRole("button", { name: "Apply to code" }));
    expect(within(details()).getByRole("button", { name: "Applying…" })).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(within(details()).getByRole("alert")).toHaveTextContent(NO_ANSWER);
    expect(within(details()).getByRole("button", { name: "Apply to code" })).toBeVisible();
  });

  it("never lets a late answer to an earlier action end or mark a later one", async () => {
    const source = fakeSource();
    let answerUse = (_said: ActionOutcome) => {};
    source.source.use.mockReturnValue(
      new Promise<ActionOutcome>((resolve) => {
        answerUse = resolve;
      }),
    );
    renderWorkspace(source);
    fireEvent.click(card("Dark premium"));
    fireEvent.click(within(details()).getByRole("button", { name: "Apply to code" }));
    act(() =>
      source.publish({
        ...acmeSnapshot(),
        used: { variant: "dark", diffUrl: "#d", files: 1, canUndo: true },
      }),
    );
    fireEvent.click(within(details()).getByRole("button", { name: "Undo" }));
    act(() => source.publish({ ...acmeSnapshot(), used: null }));
    await act(async () => answerUse({ ok: false, reason: "Late refusal." }));
    expect(within(details()).queryByRole("alert")).not.toBeInTheDocument();
  });
});
