import type { Selection } from "@codual/variants-core/browser";
import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const PLANS: Selection = { kind: "part", screen: "paywall", part: "plans" };
const KEEP_DIRECTION = { concept: true, layout: false, look: false, text: true, journey: true };
const LINK = { kind: "link", url: "https://example.com/pricing" } as const;
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PNG_DATA = btoa(String.fromCharCode(...PNG_BYTES));
const SAVED_IMAGE = { kind: "image", src: `/api/references/${"a".repeat(64)}.png` } as const;
const WAIT = "Wait for this ask to finish, or stop it.";

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });
const details = () => screen.getByRole("complementary", { name: "Details" });
const message = (round: string) => within(details()).getByRole("region", { name: `${round} ask` });
const action = (round: string, name: "Retry" | "Edit") =>
  within(message(round)).getByRole("button", { name });
const boxReferences = () => within(screen.getByRole("list", { name: "References" })).getAllByRole("listitem");

/** Round 1.1: a typed ask about Plans from Dark premium, with its own Fixed, count, and an image and a link. */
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

async function showBoldPrice(user: ReturnType<typeof renderWorkspace>["user"]) {
  await user.click(card("Bold price"));
}

beforeEach(() => {
  serveImages();
});
afterEach(() => vi.restoreAllMocks());

describe("Retry", () => {
  it("sends the round again with its references, from its starting point, as a new round", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    expect(message("Round 1.1")).toHaveTextContent("“Bigger price”");
    expect(within(message("Round 1.1")).getByRole("img", { name: "Reference 1" })).toHaveAttribute(
      "src",
      SAVED_IMAGE.src,
    );
    expect(message("Round 1.1")).toHaveTextContent("from Dark premium");
    await user.click(action("Round 1.1", "Retry"));
    await vi.waitFor(() =>
      expect(source.ask).toHaveBeenCalledWith({
        text: "Bigger price",
        quickAsk: null,
        from: "dark",
        selection: PLANS,
        keep: KEEP_DIRECTION,
        mode: "explore",
        count: 2,
        references: [{ kind: "image", data: PNG_DATA }, LINK],
      }),
    );
    expect(source.pick).not.toHaveBeenCalled();
  });

  it("repeats an older round without its images, and says they weren't saved", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(message("Round 1")).toHaveTextContent("This round's images weren't saved");
    await user.click(action("Round 1", "Retry"));
    await vi.waitFor(() =>
      expect(source.ask).toHaveBeenCalledWith({
        text: "More like this",
        quickAsk: "new-designs",
        from: "original",
        selection: { kind: "screen", screen: "paywall" },
        keep: acmeSnapshot().asks[0]!.keep,
        mode: "explore",
        count: 2,
      }),
    );
  });

  it("says so, and sends nothing, when the round's images are gone", async () => {
    serveImages({ isGone: true });
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Retry"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Codual can't find this round's images any more.",
    );
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("counts an image that takes too long as gone, and sends nothing", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Retry"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Codual can't find this round's images any more.",
    );
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("shows the new round beside the old one, under the same starting point", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(twoRounds()));
    vi.mocked(source.ask).mockResolvedValue({ ok: true, askId: "r3" });
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Retry"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalled());
    act(() => publish(twoRounds({ ...ROUND_TWO, id: "r3", variants: ["bold-2"] })));
    const tree = screen.getByRole("complementary", { name: "Variants" });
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
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent("Changes: Plans");
    await user.click(screen.getByRole("button", { name: "Remove reference 2" }));
    await user.type(askBox(), " and bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith({
      text: "Bigger price and bolder",
      quickAsk: null,
      from: "dark",
      selection: PLANS,
      keep: KEEP_DIRECTION,
      mode: "explore",
      count: 2,
      references: [{ kind: "image", data: PNG_DATA }],
    });
    expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
  });

  it("sends the round's starting point, Fixed and section at once, before the workspace shows them", async () => {
    const slow = fakeSource(twoRounds());
    slow.source.pick.mockImplementation(() => {});
    slow.source.fix.mockImplementation(() => {});
    const { source, user } = renderWorkspace(slow);
    await user.click(card("Bold price"));
    await user.click(action("Round 1.1", "Edit"));
    await vi.waitFor(() => expect(boxReferences()).toHaveLength(2));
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
    expect(source.pick).toHaveBeenLastCalledWith("original");
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("drops images that finish loading after the edit was cancelled", async () => {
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

  it("cancels the edit of a chip's round on Escape, rather than only removing the chip", async () => {
    const { user } = renderWorkspace(fakeSource(twoRounds()));
    await user.click(screen.getByRole("treeitem", { name: /^Round 1 · / }));
    await user.click(card("Dark premium"));
    await user.click(action("Round 1", "Edit"));
    expect(screen.getByRole("button", { name: "Remove More like this" })).toBeVisible();
    await user.type(askBox(), "{Escape}");
    expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove More like this" })).not.toBeInTheDocument();
  });

  it("fills in a chip's round as its chip, keeping what it sent besides its name", async () => {
    const area = "More like this\n\nChange only what's in this area of the screen.";
    const snapshot = twoRounds();
    const [first, ...rest] = snapshot.asks;
    const { source, user } = renderWorkspace(
      fakeSource({ ...snapshot, asks: [{ ...first!, text: area }, ...rest] }),
    );
    await user.click(screen.getByRole("treeitem", { name: /^Round 1 · / }));
    await user.click(card("Dark premium"));
    await user.click(action("Round 1", "Edit"));
    expect(screen.getByRole("button", { name: "Remove More like this" })).toBeVisible();
    expect(askBox()).toHaveValue("Change only what's in this area of the screen.");
    expect(source.fix).not.toHaveBeenCalled();
  });
});

describe("Retry and Edit wait their turn", () => {
  it("are off while an ask runs, with why", async () => {
    const running = twoRounds();
    const { source, user } = renderWorkspace(
      fakeSource({
        ...running,
        asks: running.asks.map((ask) => ({ ...ask, seconds: ask.id === "r2" ? null : 41 })),
      }),
    );
    await showBoldPrice(user);
    for (const name of ["Retry", "Edit"] as const) {
      expect(action("Round 1.1", name)).toHaveAttribute("aria-disabled", "true");
      await user.click(action("Round 1.1", name));
    }
    await user.hover(action("Round 1.1", "Retry"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(WAIT);
    expect(source.ask).not.toHaveBeenCalled();
    expect(askBox()).toHaveValue("");
  });

  it("keep focus on Retry once sent, as it turns off until the new round shows", async () => {
    const { source, user } = renderWorkspace(fakeSource(twoRounds()));
    await showBoldPrice(user);
    await user.click(action("Round 1.1", "Retry"));
    expect(action("Round 1.1", "Retry")).toHaveAttribute("aria-disabled", "true");
    expect(action("Round 1.1", "Retry")).toHaveFocus();
    await user.click(action("Round 1.1", "Retry"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalledTimes(1));
  });
});
