import { act, cleanup, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Ask, VariantsSnapshot } from "../src/types.js";
import { fakeSource } from "./helpers/acme.js";
import { lockChip, scopeChip } from "./helpers/ask-chips.js";
import { renderWorkspace } from "./helpers/render.js";
import { contentOf, numbersShown, roundFrom, row, workspaceOf } from "./helpers/rounds.js";

const WHY = "Stopped before any design was ready.";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const LINK = { kind: "link", url: "https://example.com/pricing" } as const;
const KEEP_DIRECTION = { concept: true, layout: false, look: false, text: true, journey: true };
const ROUNDS = [roundFrom("a", "original", { variants: ["a1", "a2"] }), roundFrom("b", "a1")];
/** “Calmer”, about Plans from Look a1, with its own count, locks and a link: stopped before any design was ready. */
const LOST = roundFrom("e", "a1", {
  text: "Calmer",
  variants: [],
  count: 4,
  selection: { kind: "part", screen: "paywall", part: "plans" },
  keep: KEEP_DIRECTION,
  references: [LINK],
  ended: "stopped",
});
/** Exactly what sent “Calmer”, as Ask again sends it. */
const CALMER_AGAIN = {
  text: "Calmer",
  quickAsk: null,
  from: "a1",
  selection: LOST.selection,
  screenName: "Paywall",
  keep: KEEP_DIRECTION,
  keepOnce: true,
  mode: "explore",
  count: 4,
  references: [LINK],
};

const box = () => screen.getByRole("textbox", { name: "Your ask" });
const line = () => screen.queryByRole("region", { name: "Last ask" });
const lineButton = (name: string) => within(line()!).getByRole("button", { name });
const references = () => screen.queryAllByRole("button", { name: /^Remove reference/ });
const thread = () => screen.getByRole("list", { name: "Asks that led here" });

const running = (ask: Ask = LOST): VariantsSnapshot =>
  workspaceOf([...ROUNDS, { ...ask, seconds: null }], "a1");
const emptied = (ask: Ask = LOST): VariantsSnapshot => ({
  ...workspaceOf(ROUNDS, "a1"),
  emptyAsk: { ask, why: WHY },
});
const otherScreen = (): VariantsSnapshot => ({ ...workspaceOf([]), screen: "home" });

/** The page with “Calmer” just sent from its ask box as `ask`; `end` ends it with nothing made. */
async function sent(ask: Ask = LOST) {
  const rendered = renderWorkspace(fakeSource(workspaceOf(ROUNDS, "a1")));
  rendered.source.ask.mockResolvedValue({ ok: true, askId: ask.id });
  await rendered.user.type(box(), "Calmer{Enter}");
  act(() => rendered.publish(running(ask)));
  return { ...rendered, end: () => act(() => rendered.publish(emptied(ask))) };
}

describe("an ask that makes nothing", () => {
  it("is a round while it runs, then none in the Tree or the thread, its number free", async () => {
    const { user, publish, end } = await sent();
    expect(numbersShown()).toEqual(["1", "1.1", "1.2"]);
    end();
    expect(numbersShown()).toEqual(["1", "1.1"]);
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    expect(thread()).toHaveTextContent("Ask a");
    expect(thread()).not.toHaveTextContent("Calmer");
    act(() => publish(workspaceOf([...ROUNDS, roundFrom("n", "a1")], "a1")));
    await user.click(screen.getByRole("tab", { name: "Tree" }));
    expect(row("1.2")).toHaveAccessibleName(/“Ask n”/);
  });

  it("says why above the box, and is put back whole: words, count, section, references and locks", async () => {
    const { source, end } = await sent();
    expect(line()).toBeNull();
    end();
    expect(line()).toHaveTextContent(WHY);
    expect(screen.getByText(WHY, { selector: "[aria-live]" })).toBeInTheDocument();
    expect(box()).toHaveValue("Calmer");
    expect(screen.getByRole("button", { name: "Variants per ask: 4" })).toBeVisible();
    expect(scopeChip()).toHaveTextContent("Plans");
    await vi.waitFor(() => expect(references()).toHaveLength(1));
    expect(source.fix).not.toHaveBeenCalled();
    expect(lockChip()).toHaveAccessibleName("3 locked: Design direction, Text, User journey");
  });

  it("shows the agent's reply in both views as a reply, with no Ask again, until it's dismissed", async () => {
    const reply =
      "You asked for Home, but the selected screen is Paywall. Pick Home in the screen list (if it isn't there, it " +
      "can't be previewed yet), or say what to change on Paywall.";
    const { source, user } = renderWorkspace(
      fakeSource({ ...emptied(), emptyAsk: { ask: LOST, why: reply, isReply: true } }),
    );
    const shown = () => screen.getByRole("region", { name: "Reply" });
    expect(shown()).toHaveTextContent(reply);
    expect(line()).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    expect(shown()).toHaveTextContent(reply);
    expect(within(shown()).queryByRole("button", { name: "Ask again" })).toBeNull();
    expect(box()).toHaveValue("");
    await user.click(within(shown()).getByRole("button", { name: "Dismiss" }));
    expect(source.dismissEmptyAsk).toHaveBeenCalledExactlyOnceWith("e");
  });

  it("leaves what was typed since, and Ask again sends exactly the old ask, once", async () => {
    const { source, user, end } = await sent();
    await user.type(box(), "Bolder");
    end();
    expect(box()).toHaveValue("Bolder");
    expect(references()).toHaveLength(0);
    source.ask.mockClear();
    await user.dblClick(lineButton("Ask again"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalledExactlyOnceWith(CALMER_AGAIN));
    expect(box()).toHaveValue("Bolder");
  });

  it("is put back when it ended before it ever showed", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(workspaceOf(ROUNDS, "a1")));
    source.ask.mockReturnValue(new Promise(() => {}));
    await user.type(box(), "Calmer{Enter}");
    act(() => publish(emptied()));
    expect(box()).toHaveValue("Calmer");
  });

  it("only shows its line when another window or the chat asked it", () => {
    const { publish } = renderWorkspace(fakeSource(running()));
    act(() => publish(emptied()));
    expect(line()).toHaveTextContent(WHY);
    expect(box()).toHaveValue("");
  });

  it("is put back after a reload", () => {
    renderWorkspace(fakeSource(emptied()));
    expect(line()).toHaveTextContent(WHY);
    expect(box()).toHaveValue("Calmer");
  });

  it("goes with its screen while unchanged and comes back with it; changed, it stays", async () => {
    const { publish, user } = renderWorkspace(fakeSource(emptied()));
    await vi.waitFor(() => expect(references()).toHaveLength(1));
    act(() => publish(otherScreen()));
    expect(line()).toBeNull();
    expect(box()).toHaveValue("");
    expect(references()).toHaveLength(0);
    act(() => publish(emptied()));
    expect(box()).toHaveValue("Calmer");
    await user.type(box(), " still");
    act(() => publish(otherScreen()));
    expect(box()).toHaveValue("Calmer still");
  });

  it("brings none of its images to another screen opened while they load, changed or not", async () => {
    let load = (_response: Response) => {};
    vi.spyOn(globalThis, "fetch").mockReturnValue(
      new Promise((resolve) => {
        load = resolve;
      }),
    );
    const image = { kind: "image", src: "/api/references/a.png" } as const;
    const { publish, user } = renderWorkspace(fakeSource(emptied({ ...LOST, references: [image] })));
    await user.type(box(), " still");
    act(() => publish(otherScreen()));
    load({ ok: true, blob: async () => new Blob([PNG_BYTES]) } as Response);
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Ask" })).toBeEnabled());
    expect(box()).toHaveValue("Calmer still");
    expect(references()).toHaveLength(0);
  });

  it("puts its locks back only on the page that sent it, for its ask alone", async () => {
    renderWorkspace(fakeSource(emptied()));
    expect(lockChip()).toHaveAccessibleName("3 locked: Layout, Text, User journey");
    cleanup();
    const { source, user, end } = await sent();
    end();
    await vi.waitFor(() => expect(references()).toHaveLength(1));
    await user.type(box(), "{Enter}");
    expect(source.fix).not.toHaveBeenCalled();
    expect(source.ask).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: "Calmer", keep: KEEP_DIRECTION, keepOnce: true }),
    );
  });

  it("is put back when it was an edited round, with no edit left", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(workspaceOf(ROUNDS, "b1")));
    await user.click(contentOf("1.1")!);
    await user.click(
      within(screen.getByRole("region", { name: "Round 1.1" })).getByRole("button", { name: "Edit" }),
    );
    await user.clear(box());
    source.ask.mockResolvedValue({ ok: true, askId: "e" });
    await user.type(box(), "Calmer{Enter}");
    act(() => publish(running()));
    act(() => publish(emptied()));
    expect(box()).toHaveValue("Calmer");
    expect(screen.queryByRole("region", { name: "Editing a round" })).not.toBeInTheDocument();
  });

  it("of a redo only shows its line, and Ask again redoes the same design", async () => {
    const redo = roundFrom("r", "a1", { mode: "refine", quickAsk: "redo", variants: [], ended: "stopped" });
    const { source, user } = renderWorkspace(fakeSource(emptied(redo)));
    expect(box()).toHaveValue("");
    await user.hover(lineButton("Ask again"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Redoes Look a1 again.");
    await user.click(lineButton("Ask again"));
    await vi.waitFor(() => expect(source.ask).toHaveBeenCalledExactlyOnceWith({ mode: "redo", from: "a1" }));
  });
});

describe("the line above the box", () => {
  it("goes with ×, which lets go of the ask and leaves the words", async () => {
    const { source, user } = renderWorkspace(fakeSource(emptied()));
    await user.click(lineButton("Dismiss"));
    expect(source.dismissEmptyAsk).toHaveBeenCalledExactlyOnceWith("e");
    expect(line()).toBeNull();
    expect(box()).toHaveValue("Calmer");
    expect(box()).toHaveFocus();
  });

  it("goes as Ask again starts it, with what it put back", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(emptied()));
    await vi.waitFor(() => expect(references()).toHaveLength(1));
    source.ask.mockResolvedValue({ ok: true, askId: "e2" });
    await user.click(lineButton("Ask again"));
    act(() => publish(running({ ...LOST, id: "e2" })));
    expect(line()).toBeNull();
    expect(box()).toHaveValue("");
    expect(references()).toHaveLength(0);
  });

  it("stays when Ask again is refused, with the words", async () => {
    const { source, user } = renderWorkspace(fakeSource(emptied()));
    source.ask.mockResolvedValue({ ok: false, reason: "The agent isn't installed." });
    await user.click(lineButton("Ask again"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The agent isn't installed.");
    expect(line()).toHaveTextContent(WHY);
    expect(box()).toHaveValue("Calmer");
  });
});
