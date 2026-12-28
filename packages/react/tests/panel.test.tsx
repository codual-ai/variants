import { act, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DesignSelector,
  SelectorSections,
  shownDesign,
  useVariantsModel,
  type VariantsModelOptions,
  VariantsPanel,
  type VariantsSource,
} from "../src/index.js";
import { acmeSnapshot, fakeSource, withRegion } from "./helpers/acme.js";
import { scopeChip } from "./helpers/ask-chips.js";
import { card } from "./helpers/render.js";
import { roundFrom, workspaceOf } from "./helpers/rounds.js";

interface HostProps extends VariantsModelOptions {
  readonly source: VariantsSource;
  readonly isLive?: boolean;
  readonly hasSendInCorner?: boolean;
  readonly showsNote?: boolean;
}

/** A host that draws its own phone beside the panel, with its own control in the ask box. */
function Host({ source, nameOfScreen, isLive = false, ...panel }: HostProps) {
  const model = useVariantsModel(source, { nameOfScreen });
  const design = shownDesign(model);
  return (
    <>
      <VariantsPanel
        model={model}
        accessory={<button type="button">Design</button>}
        canPickCount={!isLive}
        showsCurrentScreen={!isLive}
        {...panel}
      />
      {design !== null && (
        <section aria-label="Host phone">
          <h2>{design.name}</h2>
          {design.isCurrentScreen && <p>Your code</p>}
          {design.isStarred && <p>Starred</p>}
          <p>Preview {design.status.kind}</p>
          <SelectorSections model={model}>
            <button type="button" onClick={() => model.selector.setSelecting(!model.selector.isSelecting)}>
              Select a section
            </button>
          </SelectorSections>
          {design.image !== null && <img src={design.image.src} alt={design.name} />}
          <DesignSelector model={model} />
        </section>
      )}
    </>
  );
}

const hostPhone = () => screen.getByRole("region", { name: "Host phone" });

describe("the panel on its own", () => {
  it("ends the ask box with send when the host asks for it, and with the chips otherwise", () => {
    const { source } = fakeSource();
    const lastButton = () =>
      within(screen.getByRole("form", { name: "Ask for variants" }))
        .getAllByRole("button")
        .at(-1);
    const { rerender } = render(<Host source={source} />);
    expect(lastButton()).toHaveAccessibleName(/locked/i);
    rerender(<Host source={source} hasSendInCorner />);
    expect(lastButton()).toHaveAccessibleName("Ask");
  });

  it("asks about a section picked on the host's phone, or from the list when it isn't on the picture", async () => {
    const user = userEvent.setup();
    const footer = { id: "footer", label: "Footer", rect: null, inCode: true };
    render(<Host source={fakeSource(withRegion(footer)).source} />);
    const select = () => user.click(screen.getByRole("button", { name: "Select a section" }));
    await select();
    await user.click(within(hostPhone()).getByRole("button", { name: "Select Plans" }));
    expect(scopeChip()).toHaveTextContent("Plans");
    await select();
    await user.click(
      within(screen.getByRole("list", { name: "Sections" })).getByRole("button", { name: "Select Footer" }),
    );
    expect(scopeChip()).toHaveTextContent("Footer");
    expect(screen.getByRole("textbox", { name: "Your ask" })).toHaveFocus();
  });

  it("says what the design on the phone changed under its cards, and over them in the thread, only for a host that asks for it", async () => {
    const snapshot = acmeSnapshot();
    const note = snapshot.details.dark!.summary;
    const { source } = fakeSource(snapshot);
    const user = userEvent.setup();
    const { rerender } = render(<Host source={source} showsNote />);
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    await user.click(card("Dark premium"));
    expect(screen.getByText(note)).toBeVisible();
    await user.click(card("Warm minimal"));
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    expect(screen.getByText(snapshot.details.minimal!.summary)).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    const reply = screen.getByText(snapshot.details.minimal!.summary);
    expect(reply).toHaveTextContent(/^Reply: /);
    const cards = screen.getByRole("list", { name: "Round 1 variants" });
    expect(reply.compareDocumentPosition(cards)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    rerender(<Host source={source} />);
    expect(screen.queryByText(snapshot.details.minimal!.summary)).not.toBeInTheDocument();
  });

  it("says nothing about a design whose card Starred hides", async () => {
    const snapshot = { ...acmeSnapshot(), starred: ["minimal"] };
    const user = userEvent.setup();
    render(<Host source={fakeSource(snapshot).source} showsNote />);
    await user.click(card("Dark premium"));
    const note = snapshot.details.dark!.summary;
    expect(screen.getByText(note)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^Starred/ }));
    expect(card("Warm minimal")).toBeVisible();
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("says the note of a round's original under its cards while the original is on the phone", async () => {
    const snapshot = workspaceOf([roundFrom("a", "original"), roundFrom("b", "a1")], "b1");
    const a1 = { ...snapshot.details.a1!, summary: "Warmer header, calmer plans" };
    const user = userEvent.setup();
    render(
      <Host source={fakeSource({ ...snapshot, details: { ...snapshot.details, a1 } }).source} showsNote />,
    );
    await user.click(screen.getByRole("button", { name: /^Round 1\.1, Original/ }));
    expect(screen.getByText(a1.summary)).toBeVisible();
  });

  it("names its chat parts for a host's CSS", async () => {
    const parts = () =>
      new Set(
        [...document.querySelectorAll("[data-variants-part]")].map((part) =>
          part.getAttribute("data-variants-part"),
        ),
      );
    const { unmount } = render(
      <Host
        source={
          fakeSource({ ...workspaceOf([]), emptyAsk: { ask: roundFrom("e", "original"), why: "Hi!" } }).source
        }
      />,
    );
    expect(parts()).toEqual(
      new Set([
        "starters",
        "starters-title",
        "starter",
        "ask-area",
        "last-ask",
        "ask-box",
        "ask-text",
        "send",
      ]),
    );
    unmount();

    const running = roundFrom("b", "a1", { seconds: null });
    render(<Host source={fakeSource(workspaceOf([roundFrom("a", "original"), running], "b1")).source} />);
    await userEvent.setup().click(screen.getByRole("tab", { name: "Thread" }));
    expect(parts()).toEqual(
      new Set(["thread", "ask-bubble", "ask-area", "running", "ask-box", "ask-text", "queue"]),
    );
  });

  it("lists the rounds, with the host's control in the ask box, and tells the host what's on the phone", async () => {
    const { source } = fakeSource({ ...acmeSnapshot(), starred: ["dark"] });
    const user = userEvent.setup();
    // It can search, but the panel has no gallery to show what it finds.
    render(<Host source={{ ...source, find: vi.fn(async () => []) }} />);
    const askBox = screen.getByRole("form", { name: "Ask for variants" });
    expect(within(askBox).getByRole("button", { name: "Design" })).toBeInTheDocument();
    expect(hostPhone()).toHaveTextContent("Paywall");
    expect(hostPhone()).toHaveTextContent("Your code");

    await user.click(card("Dark premium"));
    expect(source.pick).toHaveBeenLastCalledWith("paywall", "dark");
    expect(within(hostPhone()).getByRole("heading")).toHaveTextContent("Dark premium");
    expect(hostPhone()).toHaveTextContent("Starred");
    expect(hostPhone()).not.toHaveTextContent("Your code");
    expect(hostPhone()).toHaveTextContent("Preview ready");
    expect(within(askBox).queryByRole("button", { name: "Find inspiration" })).not.toBeInTheDocument();
    expect(within(hostPhone()).getByRole("img", { name: "Dark premium" })).toHaveAttribute(
      "src",
      "/Dark premium.jpg",
    );
  });

  it("leaves your current screen and the count to a host whose phone is live and picks the count", () => {
    const { source } = fakeSource();
    render(<Host source={source} isLive />);
    const panel = screen.getByRole("complementary", { name: "Variants" });
    expect(within(panel).queryByRole("treeitem", { name: "Your current screen" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Variants per ask/ })).not.toBeInTheDocument();
    // Tab still reaches the tree, on a row that shows.
    expect(
      within(panel)
        .getAllByRole("treeitem")
        .filter((row) => row.tabIndex === 0),
    ).toHaveLength(1);
  });

  it("names the screen once in the ask's line, and what an ask grows from only when that's a variant", async () => {
    const { source } = fakeSource();
    render(<Host source={source} />);
    const askBox = screen.getByRole("form", { name: "Ask for variants" });
    expect(within(askBox).getByRole("button", { name: "Screen: Paywall" })).toBeVisible();
    expect(askBox).toHaveTextContent(/^Paywall·\d variants/);
    await userEvent.setup().click(card("Dark premium"));
    expect(askBox).toHaveTextContent("Paywall·Explore from Dark premium");
  });

  it("starts the ask's line with the screen, whose list searches and opens another", async () => {
    const { source } = fakeSource();
    const user = userEvent.setup();
    render(<Host source={source} />);
    const askBox = screen.getByRole("form", { name: "Ask for variants" });
    await user.click(within(askBox).getByRole("button", { name: "Screen: Paywall" }));
    await user.keyboard("hom");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Home"]);
    await user.keyboard("{Enter}");
    expect(source.open).toHaveBeenLastCalledWith("home");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("calls screens what the host calls them, found by that name or their code's", async () => {
    const { source } = fakeSource();
    const user = userEvent.setup();
    const names = new Map([
      ["paywall", "Go premium"],
      ["home", "Today"],
    ]);
    render(<Host source={source} nameOfScreen={(id) => names.get(id)} />);
    expect(hostPhone()).toHaveTextContent("Go premium");
    await user.click(screen.getByRole("button", { name: "Screen: Go premium" }));
    for (const query of ["today", "hom"]) {
      await user.clear(screen.getByRole("combobox"));
      await user.keyboard(query);
      expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Today"]);
    }
  });

  it("sends an ask with what the host calls the screen, for the agent to check the ask against", async () => {
    const { source } = fakeSource();
    const user = userEvent.setup();
    render(<Host source={source} nameOfScreen={(id) => (id === "paywall" ? "Go premium" : undefined)} />);
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Warmer colors{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ screenName: "Go premium" }));
  });

  it.each([
    ["blank", "  "],
    ["too long to send", "Go premium ".repeat(12)],
  ])("sends no screen name when the host's is %s", async (_why, name) => {
    const { source } = fakeSource();
    const user = userEvent.setup();
    render(<Host source={source} nameOfScreen={(id) => (id === "paywall" ? name : undefined)} />);
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Warmer colors{Enter}");
    expect(source.ask).toHaveBeenCalledOnce();
    expect(source.ask.mock.calls[0]?.[0]).not.toHaveProperty("screenName");
  });

  it("sends no screen name from a flow, whose asks are about one of its screens", async () => {
    const { source } = fakeSource({ ...acmeSnapshot(), screen: "onboarding" });
    const user = userEvent.setup();
    render(<Host source={source} />);
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Warmer colors{Enter}");
    expect(source.ask).toHaveBeenCalledOnce();
    expect(source.ask.mock.calls[0]?.[0]).not.toHaveProperty("screenName");
  });

  it("names a flow as one in the ask's line", () => {
    const { source } = fakeSource({ ...acmeSnapshot(), screen: "onboarding" });
    render(<Host source={source} />);
    expect(screen.getByRole("button", { name: "Flow: Onboarding" })).toBeVisible();
  });

  it("keeps its tab while the tree is empty for a moment", async () => {
    const { source, publish } = fakeSource();
    const user = userEvent.setup();
    render(<Host source={source} />);
    const thread = () => screen.getByRole("tab", { name: "Thread" });
    await user.click(thread());
    expect(thread()).toHaveAttribute("aria-selected", "true");
    act(() => publish({ ...acmeSnapshot(), tree: { current: "", variants: [] }, asks: [] }));
    expect(screen.queryByRole("tab", { name: "Thread" })).not.toBeInTheDocument();
    act(() => publish(acmeSnapshot()));
    expect(thread()).toHaveAttribute("aria-selected", "true");
  });

  it("shows nothing before the tree has a design", () => {
    const empty = acmeSnapshot();
    const { source } = fakeSource({ ...empty, tree: { current: "", variants: [] }, asks: [] });
    const { container } = render(<Host source={source} />);
    expect(container).toBeEmptyDOMElement();
  });
});
