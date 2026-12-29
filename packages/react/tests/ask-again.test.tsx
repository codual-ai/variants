import { QUEUE_FULL, type Selection } from "@codual/variants-core/browser";
import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_AGAIN_TIP } from "../src/asks/round-actions.js";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { lockChip, scopeChip } from "./helpers/ask-chips.js";
import { card, renderWorkspace } from "./helpers/render.js";

const PLANS: Selection = { kind: "part", screen: "paywall", part: "plans" };
const KEEP_DIRECTION = { concept: true, layout: false, look: false, text: true, journey: true };
const LINK = { kind: "link", url: "https://example.com/pricing" } as const;
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PNG_DATA = btoa(String.fromCharCode(...PNG_BYTES));
const SAVED_IMAGE = { kind: "image", src: `/api/references/${"a".repeat(64)}.png` } as const;

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });
const section = (round: string) => screen.getByRole("region", { name: round });
const action = (round: string, name: "Ask again" | "Edit") =>
  within(section(round)).getByRole("button", { name });
const boxReferences = () => within(screen.getByRole("list", { name: "References" })).getAllByRole("listitem");

/** Round 1.1: a typed ask about Plans from Dark premium, with its own locks, count, and an image and a link. */
const ROUND_TWO: Ask = {
  id: "r2",
  text: "Bigger price",
  mode: "explore",
  quickAsk: null,
  from: "dark",
  selection: PLANS,
  keep: KEEP_DIRECTION,
  variants: ["bold"],
  count: 2,
  references: [SAVED_IMAGE, LINK],
  seconds: 20,
};

/** Acme two rounds in, both made since references were kept, with Bold price (Round 1.1) on the phone. */
function twoRounds(...more: readonly Ask[]): VariantsSnapshot {
  const base = acmeSnapshot();
  const extra = more.flatMap((ask) => ask.variants.map((id) => variant(id, ask.from)));
  return {
    ...base,
    tree: { ...base.tree, variants: [...base.tree.variants, variant("bold", "dark"), ...extra] },
    details: {
      ...base.details,
      bold: { ...base.details.dark!, name: "Bold price" },
      ...Object.fromEntries(extra.map(({ id }) => [id, { ...base.details.dark!, name: `Again ${id}` }])),
    },
    asks: [{ ...base.asks[0]!, count: 3, references: [] }, ROUND_TWO, ...more],
  };
}

const imageResponse = (isGone = false) => {
  const blob = new Blob([PNG_BYTES], { type: "image/png" });
  return { ok: !isGone, blob: async () => blob } as Response;
};

/** Serves the saved image, or answers 404 when `isGone`; a request whose signal aborted fails, as fetch does. */
function serveImages({ isGone = false } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.signal?.aborted === true) throw new DOMException("Aborted", "AbortError");
    return imageResponse(isGone);
  });
}

/** Serves the saved image only once `release` is called. */
function serveImagesLater() {
  let release = () => {};
  const served = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    await served;
    return imageResponse();
  });
  return () => release();
}

async function openScreen(user: ReturnType<typeof renderWorkspace>["user"], search: string) {
  await user.keyboard("{Meta>}k{/Meta}");
  await user.type(screen.getByRole("combobox", { name: "Search screens and flows" }), `${search}{Enter}`);
}

async function showBoldPrice(user: ReturnType<typeof renderWorkspace>["user"]) {
  await user.click(card("Bold price"));
}

beforeEach(() => {
  serveImages();
});
afterEach(() => vi.restoreAllMocks());

describe("Ask again", () => {
  it("sends the round again with its references, from its starting point, as a new round", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Ask again"));
    await vi.waitFor(() =>
      expect(source.ask).toHaveBeenCalledWith({
        text: "Bigger price",
        quickAsk: null,
        from: "dark",
        selection: PLANS,
        screenName: "Paywall",
        keep: KEEP_DIRECTION,
        keepOnce: true,
        mode: "explore",
        count: 2,
        references: [{ kind: "image", data: PNG_DATA }, LINK],
      }),
    );
    expect(screen.getByRole("img", { name: "Bold price" })).toBeVisible();
  });

  it("says what it does, and repeats a round saved before images were kept without them", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.hover(action("Round 1", "Ask again"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Sends the same ask again as a new round. This one stays.",
    );
    await user.click(action("Round 1", "Ask again"));
    await vi.waitFor(() =>
      expect(source.ask).toHaveBeenCalledWith({
        text: "More like this",
        quickAsk: "new-designs",
        from: "original",
        selection: { kind: "screen", screen: "paywall" },
        screenName: "Paywall",
        keep: acmeSnapshot().asks[0]!.keep,
        keepOnce: true,
        mode: "explore",
        count: 2,
      }),
    );
  });

  it("says so, and sends nothing, when the round's images are gone", async () => {
    serveImages({ isGone: true });
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Ask again"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Codual can't find this ask's images any more.",
    );
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("counts an image that takes too long as gone, and sends nothing", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Ask again"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Codual can't find this ask's images any more.",
    );
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("shows the new round beside the old one, under the same starting point", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(twoRounds()));
    vi.mocked(source.ask).mockResolvedValue({ ok: true, askId: "r3" });
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Ask again"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalled());
    act(() => publish(twoRounds({ ...ROUND_TWO, id: "r3", variants: ["bold-2"] })));
    const tree = screen.getByRole("tree");
    expect(
      within(tree).getByRole("treeitem", {
        name: /^Round 1\.1 · “Bigger price”: Bold price · from Dark premium/,
      }),
    ).toBeVisible();
    expect(
      within(tree).getByRole("treeitem", { name: /^Round 1\.2 · “Bigger price”.* · from Dark premium/ }),
    ).toBeVisible();
  });
});

describe("Edit", () => {
  it("loads the round's words, references, count and section into the box, and sends a new round", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    expect(askBox()).toHaveValue("Bigger price");
    expect(askBox()).toHaveFocus();
    expect(screen.getByRole("region", { name: "Editing a round" })).toHaveTextContent(
      "Editing Round 1.1 · from Dark premium",
    );
    await vi.waitFor(() => expect(boxReferences()).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Variants per ask: 2" })).toBeVisible();
    expect(scopeChip()).toHaveTextContent(/^Changes: Plans$/);
    expect(lockChip()).toHaveAccessibleName("3 locked: Design direction, Text, User journey");
    await user.click(screen.getByRole("button", { name: "Remove reference 2" }));
    await user.type(askBox(), " and bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith({
      text: "Bigger price and bolder",
      quickAsk: null,
      from: "dark",
      selection: PLANS,
      screenName: "Paywall",
      keep: KEEP_DIRECTION,
      keepOnce: true,
      mode: "explore",
      count: 2,
      references: [{ kind: "image", data: PNG_DATA }],
    });
    expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
  });

  it("sends the round's starting point, locks and section at once, before the workspace shows them", async () => {
    const slow = fakeSource(twoRounds());
    slow.source.pick.mockImplementation(() => {});
    slow.source.fix.mockImplementation(() => {});
    const { source, user } = renderWorkspace(slow);
    await user.click(card("Bold price"));
    await user.click(action("Round 1.1", "Edit"));
    await vi.waitFor(() => expect(boxReferences()).toHaveLength(2));
    expect(lockChip()).toHaveAccessibleName("3 locked: Design direction, Text, User journey");
    await user.keyboard("{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ from: "dark", keep: KEEP_DIRECTION, selection: PLANS, count: 2 }),
    );
  });

  it("can refine at once from the round's starting point, before the workspace shows it", async () => {
    const slow = fakeSource(twoRounds());
    slow.source.pick.mockImplementation(() => {});
    const { source, user } = renderWorkspace(slow);
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    await vi.waitFor(() => expect(boxReferences()).toHaveLength(2));
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ from: "dark", mode: "refine" }));
  });

  it("puts the box back as it was on Cancel, or Escape", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await user.type(askBox(), "My own draft");
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.type(screen.getByRole("textbox", { name: "Link" }), "https://example.com/mine{Enter}");
    await showBoldPrice(user);
    for (const cancel of [
      () => user.click(screen.getByRole("button", { name: "Cancel" })),
      () => user.type(askBox(), "{Escape}"),
    ]) {
      await user.click(action("Round 1.1", "Edit"));
      await vi.waitFor(() => expect(boxReferences()).toHaveLength(2));
      await cancel();
      expect(askBox()).toHaveValue("My own draft");
      expect(boxReferences()).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Variants per ask: 3" })).toBeVisible();
      expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
    }
    expect(source.pick).toHaveBeenLastCalledWith("paywall", "bold");
    expect(screen.getByRole("img", { name: "Bold price" })).toBeVisible();
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("offers no starter asks on your current screen while a round is edited", async () => {
    const { user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    await user.click(screen.getByRole("treeitem", { name: "Your current screen" }));
    expect(screen.queryByRole("button", { name: "Try different layouts" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("treeitem", { name: "Your current screen" }));
    expect(screen.getByRole("button", { name: "Try different layouts" })).toBeVisible();
  });

  it.each<[string, (rendered: ReturnType<typeof renderWorkspace>) => Promise<unknown>]>([
    ["Cancel", ({ user }) => user.click(screen.getByRole("button", { name: "Cancel" }))],
    ["a send", ({ user }) => user.type(askBox(), "{Enter}")],
    [
      "another screen",
      async ({ source, publish, user }) => {
        const saved = source.snapshot().fixed;
        source.open.mockImplementation((id) => publish({ ...source.snapshot(), screen: id }));
        await openScreen(user, "onbo");
        expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
        expect(lockChip()).toHaveAccessibleName("3 locked: Layout, Text, User journey");
        await user.type(askBox(), "{Enter}");
        expect(source.ask).toHaveBeenLastCalledWith(expect.objectContaining({ keep: saved }));
        expect(source.ask.mock.lastCall?.[0]).not.toHaveProperty("keepOnce");
      },
    ],
    [
      "another window",
      async ({ source, publish }) => act(() => publish({ ...source.snapshot(), screen: "home" })),
    ],
  ])("locks the round's own things for its ask alone, as they were after %s", async (_, leave) => {
    const rendered = renderWorkspace(fakeSource(twoRounds()));
    const { source, user } = rendered;
    const saved = source.snapshot().fixed;
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    expect(lockChip()).toHaveAccessibleName("3 locked: Design direction, Text, User journey");
    await leave(rendered);
    expect(source.fix).not.toHaveBeenCalled();
    expect(source.snapshot().fixed).toEqual(saved);
  });

  it("changes only the edit's locks from the lock chip, for this ask", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    await user.click(lockChip());
    expect(screen.getByRole("heading", { name: "Locked for this ask" })).toBeVisible();
    await user.click(screen.getByRole("switch", { name: "Text" }));
    await user.keyboard("{Escape}");
    expect(lockChip()).toHaveAccessibleName("2 locked: Design direction, User journey");
    await user.type(askBox(), "{Enter}");
    expect(source.fix).not.toHaveBeenCalled();
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ keep: { ...KEEP_DIRECTION, text: false }, keepOnce: true }),
    );
  });

  it("drops images that finish loading after the edit was canceled", async () => {
    const release = serveImagesLater();
    const { user } = renderWorkspace(fakeSource(twoRounds()));
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.type(screen.getByRole("textbox", { name: "Link" }), "https://example.com/mine{Enter}");
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.type(askBox(), "Mine");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    await act(async () => release());
    // Once the late load has settled, the box can send again, and kept only what was there before.
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Ask" })).toBeEnabled());
    expect(boxReferences()).toHaveLength(1);
  });

  it("drops images that finish loading after another screen ended the edit", async () => {
    const release = serveImagesLater();
    const { publish, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    act(() => publish({ ...twoRounds(), screen: "home" }));
    await act(async () => release());
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Ask" })).toBeEnabled());
    expect(screen.queryByRole("list", { name: "References" })).not.toBeInTheDocument();
  });

  it("loads a saved chip's round as its words and locks, to send as a typed ask", async () => {
    const snapshot = { ...twoRounds(), fixed: KEEP_DIRECTION };
    const [first, ...rest] = snapshot.asks;
    const chip = { ...first!, text: "More like this. Calmer" };
    const { source, user } = renderWorkspace(fakeSource({ ...snapshot, asks: [chip, ...rest] }));
    await user.click(screen.getByRole("treeitem", { name: /^Round 1 · More like this · / }));
    await user.click(card("Dark premium"));
    await user.click(action("Round 1", "Edit"));
    expect(askBox()).toHaveValue("More like this. Calmer");
    expect(lockChip()).toHaveAccessibleName("3 locked: Layout, Text, User journey");
    await user.type(askBox(), " still{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ text: "More like this. Calmer still", quickAsk: null, keep: chip.keep }),
    );
  });
});

describe("a round saved when an Explore could make 1", () => {
  const AT_LEAST = "Explore now makes at least 2 variants, so Ask again and Edit ask for 2.";
  const { count: _count, ...uncounted } = ROUND_TWO;

  it.each([
    ["its count", { ...ROUND_TWO, count: 1, references: [] }],
    ["no count, but 1 variant", { ...uncounted, references: [] }],
  ])("is asked again as 2, and says so, with %s", async (_saved, round) => {
    const snapshot = twoRounds();
    const { source, user } = renderWorkspace(fakeSource({ ...snapshot, asks: [snapshot.asks[0]!, round] }));
    await showBoldPrice(user);
    await user.hover(action("Round 1.1", "Ask again"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(AT_LEAST);
    await user.click(action("Round 1.1", "Ask again"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ count: 2 })));
  });

  it("is edited as 2, which the box says while it asks for 2", async () => {
    const snapshot = twoRounds();
    const round = { ...ROUND_TWO, count: 1, references: [] };
    const { source, user } = renderWorkspace(fakeSource({ ...snapshot, asks: [snapshot.asks[0]!, round] }));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Edit"));
    const bar = screen.getByRole("region", { name: "Editing a round" });
    expect(bar).toHaveTextContent(AT_LEAST);
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(bar).not.toHaveTextContent(AT_LEAST);
    await user.click(screen.getByRole("radio", { name: "Explore" }));
    await user.click(screen.getByRole("button", { name: "Variants per ask: 2" }));
    await user.click(screen.getByRole("menuitemradio", { name: "4 variants" }));
    expect(bar).not.toHaveTextContent(AT_LEAST);
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ count: 4 }));
  });
});

describe("Ask again and Edit wait their turn", () => {
  it("are off while the queue is full, with why", async () => {
    const running = twoRounds();
    const queued = [1, 2, 3, 4, 5].map((each) => ({
      ...ROUND_TWO,
      id: `q${each}`,
      variants: [],
      seconds: null,
    }));
    const { source, user } = renderWorkspace(
      fakeSource({
        ...running,
        asks: running.asks.map((ask) => ({ ...ask, seconds: ask.id === "r2" ? null : 41 })),
        queue: { asks: queued, isHeld: false },
      }),
    );
    await showBoldPrice(user);
    for (const name of ["Ask again", "Edit"] as const) {
      expect(action("Round 1.1", name)).toHaveAttribute("aria-disabled", "true");
      await user.click(action("Round 1.1", name));
    }
    await user.hover(action("Round 1.1", "Ask again"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(QUEUE_FULL);
    expect(source.ask).not.toHaveBeenCalled();
    expect(askBox()).toHaveValue("");
  });

  it("keep focus on Ask again once sent, as it turns off until the new round shows", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Ask again"));
    expect(action("Round 1.1", "Ask again")).toHaveAttribute("aria-disabled", "true");
    expect(action("Round 1.1", "Ask again")).toHaveFocus();
    await user.unhover(action("Round 1.1", "Ask again"));
    await user.hover(action("Round 1.1", "Ask again"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(ASK_AGAIN_TIP);
    await user.click(action("Round 1.1", "Ask again"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalledTimes(1));
  });
});
