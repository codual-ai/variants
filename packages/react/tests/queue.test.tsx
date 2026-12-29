import { QUEUE_FULL, type Selection } from "@codual/variants-core/browser";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionOutcome, Ask } from "../src/types.js";
import { EDIT_ANSWER_MS, STILL_QUEUED } from "../src/workspace/queue.js";
import { fakeSource, firstAsk } from "./helpers/acme.js";
import { answerLater } from "./helpers/answer-later.js";
import { lockChip, scopeChip } from "./helpers/ask-chips.js";
import { renderWorkspace } from "./helpers/render.js";
import { roundFrom, row, workspaceOf } from "./helpers/rounds.js";

const PLANS: Selection = { kind: "part", screen: "paywall", part: "plans" };
const KEEP_CONCEPT = { concept: true, layout: false, look: false, text: false, journey: false };
const LINK = { kind: "link", url: "https://example.com/pricing" } as const;
const STARTING = "That ask is starting, so it can't be taken out.";
const NOT_RUNNING = "That ask isn't running any more.";
const BOX_IN_USE = "Send or clear what’s in the ask box first, so neither is lost.";

const RUNNING = roundFrom("a", "original", { seconds: null, references: [] });
const queued = (id: string, patch: Partial<Ask> = {}) =>
  roundFrom(id, "a1", { variants: [], seconds: null, references: [], ...patch });
/** Round 1.1, waiting: a typed Explore of 3 about Plans, with its own locks and a link. */
const WARMER = queued("q", {
  text: "Warmer",
  count: 3,
  selection: PLANS,
  keep: KEEP_CONCEPT,
  references: [LINK],
});

/** Two asks waiting, with no pictures or links. */
const TWO_PLAIN = [queued("q1", { text: "Warm" }), queued("q2", { text: "Calm" })];

/** Round 1 running, with Look a1 on the phone, and these asks in the queue. */
const withQueue = (asks: readonly Ask[], isHeld = false) => ({
  ...workspaceOf([RUNNING], "a1"),
  queue: { asks, isHeld },
});

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });
/** A queued row's button, which is for the pointer; keyboards and screen readers use the selected round's. */
const button = (round: string, name: string) =>
  within(row(round)).getByRole("button", { name: `${name} Round ${round}`, hidden: true });
const section = (round: string) => screen.getByRole("region", { name: `Round ${round}` });
const TOOLTIP_SETTLE_MS = 300;
const askForm = () => screen.getByRole("form", { name: "Ask for variants" });

afterEach(() => vi.useRealTimers());

describe("sending while an ask runs", () => {
  it("adds to the queue once, however fast it's pressed, and shows it where its round will be", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue([])));
    source.ask.mockResolvedValue({ ok: true, askId: "q" });
    await user.type(askBox(), "Warmer");
    await user.dblClick(within(askForm()).getByRole("button", { name: "Queue" }));
    fireEvent.keyDown(askBox(), { key: "Enter" });
    expect(source.ask).toHaveBeenCalledTimes(1);
    expect(firstAsk(source)).toMatchObject({ text: "Warmer", from: "a1" });
    act(() => publish(withQueue([WARMER])));
    expect(screen.getByText("Added to the queue")).toHaveAttribute("aria-live", "polite");
    expect(row("1.1")).toHaveTextContent("WarmerIn the queue · starts when the one before it is done");
    expect(screen.getByText("1 in the queue")).toBeVisible();
    await user.type(askBox(), "Calmer{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(2);
  });

  it("says plainly when the queue is full, and sends nothing", async () => {
    const full = [1, 2, 3, 4, 5].map((each) => queued(`q${each}`));
    const { source, user } = renderWorkspace(fakeSource(withQueue(full)));
    expect(askForm()).toHaveTextContent(QUEUE_FULL);
    await user.type(askBox(), "Warmer{Enter}");
    expect(source.ask).not.toHaveBeenCalled();
    expect(askBox()).toHaveValue("Warmer");
  });

  it("shows queued asks in the thread too, with their buttons", async () => {
    const { user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    await user.click(screen.getByRole("tab", { name: "Thread" }));
    const turn = screen.getByRole("list", { name: "Asks that led here" }).lastElementChild as HTMLElement;
    expect(turn).toHaveTextContent(/Warmer.*In the queue · starts when the one before it is done/);
    expect(within(turn).getByRole("button", { name: "Edit Round 1.1" })).toBeVisible();
    expect(within(turn).queryByRole("button", { name: "Ask again" })).not.toBeInTheDocument();
  });
});

describe("Remove", () => {
  it("takes the ask out once, and the row goes only when Codual says", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockResolvedValue({ ok: true });
    expect(row("1.1")).toHaveAccessibleName(/ · select it for Edit and Remove$/);
    expect(button("1.1", "Remove")).toHaveAttribute("tabindex", "-1");
    row("1.1").focus();
    await user.keyboard("{Enter}");
    within(section("1.1")).getByRole("button", { name: "Remove Round 1.1" }).focus();
    await user.keyboard("{Enter}");
    expect(askBox()).toHaveFocus();
    await user.click(button("1.1", "Remove"));
    expect(source.unqueue).toHaveBeenCalledExactlyOnceWith("q");
    expect(row("1.1")).toBeVisible();
    act(() => publish(withQueue([])));
    expect(screen.queryByText("1 in the queue")).not.toBeInTheDocument();
  });

  it("locks the box and the other queued asks' buttons quietly while it's taken, keeping what's typed", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue(TWO_PLAIN)));
    source.unqueue.mockResolvedValue({ ok: true });
    await user.click(button("1.1", "Remove"));
    for (const name of ["Edit", "Remove"]) {
      expect(button("1.2", name)).toHaveAttribute("aria-disabled", "true");
      await user.hover(button("1.2", name));
      // Past the tooltip's opening delay, so one that would show has.
      await new Promise((resolve) => setTimeout(resolve, TOOLTIP_SETTLE_MS));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      await user.unhover(button("1.2", name));
    }
    await user.type(askBox(), "Mine{Enter}");
    expect(askBox()).toHaveValue("Mine");
    expect(source.ask).not.toHaveBeenCalled();
    const queue = screen.getByRole("button", { name: "Queue" });
    expect(queue).toBeDisabled();
    expect(queue).not.toHaveAttribute("aria-busy");
    expect(askForm()).not.toHaveTextContent("One moment");
    act(() => publish(withQueue(TWO_PLAIN.slice(1))));
    expect(button("1.1", "Remove")).not.toHaveAttribute("aria-disabled");
    expect(queue).toBeEnabled();
  });

  it("leaves Stop working while it's taken, and locks it quietly while Stop is taken", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue(TWO_PLAIN)));
    source.unqueue.mockReturnValue(new Promise(() => {}));
    await user.click(button("1.1", "Remove"));
    const strip = screen.getByRole("region", { name: "Running ask" });
    await user.click(within(strip).getByRole("button", { name: "Stop" }));
    expect(source.stop).toHaveBeenCalledExactlyOnceWith("a");
    expect(within(strip).getByRole("button", { name: "Stopping…" })).toHaveAttribute("aria-busy", "true");
    expect(button("1.2", "Remove")).toHaveAttribute("aria-disabled", "true");
  });

  it("lets neither it nor Stop take the other's error as its own, nor Stop's refusal hide its", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue(TWO_PLAIN)));
    const remove = answerLater();
    source.unqueue.mockReturnValue(remove.answered);
    const stop = answerLater();
    source.stop.mockReturnValue(stop.answered);
    await user.click(button("1.1", "Remove"));
    const strip = screen.getByRole("region", { name: "Running ask" });
    await user.click(within(strip).getByRole("button", { name: "Stop" }));
    act(() => publish({ ...withQueue(TWO_PLAIN), error: "Something went wrong." }));
    expect(within(strip).getByRole("button", { name: "Stopping…" })).toBeVisible();
    await act(async () => stop.answer({ ok: false, reason: NOT_RUNNING }));
    act(() => publish({ ...withQueue(TWO_PLAIN), error: NOT_RUNNING }));
    expect(button("1.2", "Remove")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Queue" })).toBeDisabled();
    await act(async () => remove.answer({ ok: false, reason: STARTING }));
    expect(within(askForm()).getByRole("alert")).toHaveTextContent(STARTING);
  });

  it("shows why Stop failed after an earlier refusal", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockResolvedValue({ ok: false, reason: STARTING });
    await user.click(button("1.1", "Remove"));
    await within(askForm()).findByRole("alert");
    await user.click(
      within(screen.getByRole("region", { name: "Running ask" })).getByRole("button", { name: "Stop" }),
    );
    act(() => publish({ ...withQueue([WARMER]), error: NOT_RUNNING }));
    expect(within(askForm()).getByRole("alert")).toHaveTextContent(NOT_RUNNING);
  });

  it("shows why Codual refused", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockResolvedValue({ ok: false, reason: STARTING });
    await user.click(button("1.1", "Remove"));
    expect(await within(askForm()).findByRole("alert")).toHaveTextContent(STARTING);
  });
});

describe("Edit", () => {
  it("takes the ask out and puts all of it back in the box, which sends just what it shows", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockResolvedValue({ ok: true });
    await user.click(button("1.1", "Edit"));
    expect(source.unqueue).toHaveBeenCalledExactlyOnceWith("q");
    expect(askBox()).toHaveValue("Warmer");
    expect(scopeChip()).toHaveTextContent("Plans");
    expect(lockChip()).toHaveTextContent("1 locked");
    expect(
      await within(screen.getByRole("list", { name: "References" })).findByText(/example\.com/),
    ).toBeVisible();
    act(() => publish(withQueue([])));
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        text: "Warmer",
        from: "a1",
        mode: "explore",
        count: 3,
        selection: PLANS,
        keep: KEEP_CONCEPT,
        references: [LINK],
      }),
    );
  });

  it("puts the box back as it was when the ask started first, and says why", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockResolvedValue({ ok: false, reason: STARTING });
    await user.click(button("1.1", "Edit"));
    expect(await within(askForm()).findByRole("alert")).toHaveTextContent(STARTING);
    expect(askBox()).toHaveValue("");
    expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
  });

  it("keeps what was typed when Codual refuses, without the Editing label, and says why", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    const { answered, answer } = answerLater();
    source.unqueue.mockReturnValue(answered);
    await user.click(button("1.1", "Edit"));
    await user.type(askBox(), " please");
    await act(async () => answer({ ok: false, reason: STARTING }));
    expect(askBox()).toHaveValue("Warmer please");
    expect(within(askForm()).getByRole("alert")).toHaveTextContent(STARTING);
    expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
    expect(lockChip()).toHaveTextContent("1 locked");
    expect(row("1.1")).toHaveTextContent("Warmer");
  });

  it("puts the box back as it was when Codual refuses after its words were cleared", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    const { answered, answer } = answerLater();
    source.unqueue.mockReturnValue(answered);
    await user.click(button("1.1", "Edit"));
    await user.clear(askBox());
    await act(async () => answer({ ok: false, reason: STARTING }));
    expect(scopeChip()).not.toHaveTextContent("Plans");
    expect(lockChip()).not.toHaveTextContent("1 locked");
  });

  it("Cancel leaves the ask in the box, words, references and locks, as it's out of the queue", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockResolvedValue({ ok: true });
    await user.click(button("1.1", "Edit"));
    await within(screen.getByRole("list", { name: "References" })).findByText(/example\.com/);
    act(() => publish(withQueue([])));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
    expect(askBox()).toHaveValue("Warmer");
    expect(lockChip()).toHaveTextContent("1 locked");
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        text: "Warmer",
        count: 3,
        selection: PLANS,
        keep: KEEP_CONCEPT,
        references: [LINK],
      }),
    );
  });

  it("keeps what was typed after Cancel when the refusal comes late", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    const { answered, answer } = answerLater();
    source.unqueue.mockReturnValue(answered);
    await user.click(button("1.1", "Edit"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.type(askBox(), " please");
    await act(async () => answer({ ok: false, reason: STARTING }));
    expect(askBox()).toHaveValue("Warmer please");
  });

  it("puts the box back, saying it may still be queued, when Codual doesn't answer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { source } = renderWorkspace(fakeSource(withQueue([WARMER])));
    source.unqueue.mockReturnValue(new Promise(() => {}));
    fireEvent.click(button("1.1", "Edit"));
    expect(askBox()).toHaveValue("Warmer");
    await act(() => vi.advanceTimersByTimeAsync(EDIT_ANSWER_MS));
    expect(askBox()).toHaveValue("");
    expect(within(askForm()).getByRole("alert")).toHaveTextContent(STILL_QUEUED);
  });

  it("puts a late-taken ask back in an empty box, or says what it asked", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { source } = renderWorkspace(fakeSource(withQueue(TWO_PLAIN)));
    const answers: ((outcome: ActionOutcome) => void)[] = [];
    source.unqueue.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    fireEvent.click(button("1.1", "Edit"));
    await act(() => vi.advanceTimersByTimeAsync(EDIT_ANSWER_MS));
    await act(async () => answers[0]?.({ ok: true }));
    expect(askBox()).toHaveValue("Warm");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.change(askBox(), { target: { value: "" } });
    fireEvent.click(button("1.2", "Edit"));
    await act(() => vi.advanceTimersByTimeAsync(EDIT_ANSWER_MS));
    fireEvent.change(askBox(), { target: { value: "Mine" } });
    await act(async () => answers[1]?.({ ok: true }));
    expect(askBox()).toHaveValue("Mine");
    expect(within(askForm()).getByRole("alert")).toHaveTextContent(
      "Codual took Round 1.2 out of the queue after all. It asked: “Calm”",
    );
  });

  it("clears the words after Cancel when Codual says the ask started, so it can't be sent twice", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    const { answered, answer } = answerLater();
    source.unqueue.mockReturnValue(answered);
    await user.click(button("1.1", "Edit"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => answer({ ok: false, reason: STARTING }));
    expect(askBox()).toHaveValue("");
    expect(within(askForm()).getByRole("alert")).toHaveTextContent(STARTING);
  });

  it("is on again once the box is cleared after Cancel", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue(TWO_PLAIN)));
    source.unqueue.mockResolvedValue({ ok: true });
    await user.click(button("1.1", "Edit"));
    act(() => publish(withQueue(TWO_PLAIN.slice(1))));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(button("1.1", "Edit")).toHaveAttribute("aria-disabled", "true");
    await user.clear(askBox());
    expect(button("1.1", "Edit")).not.toHaveAttribute("aria-disabled");
  });

  it("is off while the box holds something, saying so, and loses neither", async () => {
    const { source, user } = renderWorkspace(fakeSource(withQueue([WARMER])));
    await user.type(askBox(), "Mine");
    await user.hover(button("1.1", "Edit"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(BOX_IN_USE);
    await user.click(button("1.1", "Edit"));
    expect(source.unqueue).not.toHaveBeenCalled();
    expect(askBox()).toHaveValue("Mine");
    expect(row("1.1")).toHaveTextContent("Warmer");
  });

  it("isn't offered on a redo", () => {
    renderWorkspace(fakeSource(withQueue([queued("r", { mode: "refine", quickAsk: "redo" })])));
    expect(within(row("1.1")).queryByRole("button", { name: /^Edit/, hidden: true })).not.toBeInTheDocument();
    expect(button("1.1", "Remove")).toBeVisible();
  });
});

describe("after a restart", () => {
  it("waits for Start on the first ask, and starts it once", async () => {
    const asks = [queued("q1", { text: "First" }), queued("q2", { text: "Second" })];
    const { source, user } = renderWorkspace(fakeSource({ ...withQueue(asks, true), asks: [] }));
    expect(row("1")).toHaveTextContent("In the queue · Codual restarted, so it waits for Start");
    expect(within(row("2")).queryByRole("button", { name: /^Start/, hidden: true })).not.toBeInTheDocument();
    await user.dblClick(button("1", "Start"));
    await vi.waitFor(() => expect(source.startQueue).toHaveBeenCalledExactlyOnceWith("q1"));
  });
});

describe("never paying twice", () => {
  it("doesn't count an earlier ask ending with nothing as the send that's waiting", async () => {
    const { source, publish, user } = renderWorkspace(fakeSource(withQueue([])));
    await user.type(askBox(), "Warmer{Enter}");
    const base = withQueue([]);
    act(() => publish({ ...base, asks: [], emptyAsk: { ask: RUNNING, why: "Stopped." } }));
    await user.type(askBox(), "Calmer{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(1);
    act(() =>
      publish({
        ...base,
        asks: [],
        emptyAsk: { ask: RUNNING, why: "Stopped." },
        queue: { asks: [WARMER], isHeld: false },
      }),
    );
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(2);
  });

  it("empties the box of an ask put back once Ask again queues it", async () => {
    const lost = roundFrom("e", "a1", { text: "Bolder", variants: [], references: [], ended: "stopped" });
    const { source, publish, user } = renderWorkspace(
      fakeSource({ ...withQueue([]), emptyAsk: { ask: lost, why: "Stopped." } }),
    );
    expect(askBox()).toHaveValue("Bolder");
    source.ask.mockResolvedValue({ ok: true, askId: "q" });
    const askAgain = () =>
      within(screen.getByRole("region", { name: "Last ask" })).getByRole("button", { name: "Ask again" });
    await user.click(askAgain());
    expect(askAgain()).toHaveAttribute("aria-disabled", "true");
    act(() => publish(withQueue([queued("q", { text: "Bolder" })])));
    await vi.waitFor(() => expect(askBox()).toHaveValue(""));
    expect(source.ask).toHaveBeenCalledTimes(1);
  });

  it("keeps what's sent while the last ask is still starting in the box, quietly, then queues it", async () => {
    const done = { ...RUNNING, seconds: 30 };
    const calmer = queued("q2", { text: "Calm" });
    const { source, publish, user } = renderWorkspace(fakeSource(workspaceOf([done], "a1")));
    source.ask
      .mockResolvedValueOnce({ ok: true, askId: "b" })
      .mockResolvedValueOnce({ ok: true, askId: "q2" });
    await user.type(askBox(), "Big{Enter}");
    await user.type(askBox(), "Calm{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(1);
    expect(askBox()).toHaveValue("Calm");
    expect(askForm()).not.toHaveTextContent("One moment");
    expect(screen.getByRole("button", { name: "Ask" })).toHaveAttribute("aria-busy", "true");
    const started = roundFrom("b", "a1", { text: "Big", seconds: null, references: [] });
    act(() => publish(workspaceOf([done, started], "a1")));
    await user.type(askBox(), "{Enter}");
    await user.type(askBox(), "Top{Enter}");
    expect(askBox()).toHaveValue("Top");
    act(() => publish({ ...workspaceOf([done, started], "a1"), queue: { asks: [calmer], isHeld: false } }));
    await user.type(askBox(), "{Enter}");
    expect(source.ask.mock.calls.map(([request]) => ("text" in request ? request.text : ""))).toEqual([
      "Big",
      "Calm",
      "Top",
    ]);
  });
});
