import { act, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeSource } from "./helpers/acme.js";
import { renderWorkspace } from "./helpers/render.js";
import { roundFrom, row, workspaceOf } from "./helpers/rounds.js";

/** Round 1 "a" (three looks), 1.1 "x" from its third, 1.2 "b" from its second, and 1.2.1 "c" (two looks) from "b". */
const ASKS = [
  roundFrom("a", "original", { variants: ["a1", "a2", "a3"], count: 3 }),
  roundFrom("x", "a3"),
  roundFrom("b", "a2"),
  roundFrom("c", "b1", { variants: ["c1", "c2"], count: 2 }),
];

const showView = (user: UserEvent, name: "Variants" | "Thread") =>
  user.click(screen.getByRole("tab", { name }));

const thread = () => screen.getByRole("list", { name: "Asks that led here" });
const turnItems = () => [...thread().children].filter((item) => item instanceof HTMLElement);
const wordsOf = (item: HTMLElement) => item.querySelector("p")?.textContent?.replace("You asked: ", "");
const askWords = () => turnItems().map(wordsOf);
const askItem = (words: string) => turnItems().find((item) => wordsOf(item) === words)!;
const cards = (words: string) => [...askItem(words).querySelectorAll<HTMLElement>("[data-variant]")];
/** The names of an answer's cards that show, folded ones left out. */
const answerNames = (words: string) =>
  cards(words)
    .filter((card) => card.closest("[inert]") === null)
    .map((card) => card.getAttribute("aria-label")!.split(", ")[1]);
const answer = (words: string, name: string) =>
  cards(words).find((card) => card.getAttribute("aria-label")!.includes(`, ${name}, `))!;
const pill = (words: string) =>
  within(askItem(words)).getByRole("button", { name: /^(Show \d more|Show less), / });
const fromLine = () => screen.getByText("Explore from").parentElement!;

async function openThread(current = "c1") {
  const rendered = renderWorkspace(fakeSource(workspaceOf(ASKS, current)));
  expect(screen.getByRole("tab", { name: "Variants" })).toHaveAttribute("aria-selected", "true");
  await showView(rendered.user, "Thread");
  return rendered;
}

describe("the thread", () => {
  it("shows the asks on the path to what's on the phone, oldest first, and stays in front on another screen", async () => {
    const { publish } = await openThread();
    expect(askWords()).toEqual(["Ask a", "Ask b", "Ask c"]);
    expect(
      within(askItem("Ask b")).getByRole("button", { name: "Round 1.2, show in Variants" }),
    ).toBeVisible();
    act(() => publish({ ...workspaceOf(ASKS, "c1"), screen: "home" }));
    expect(screen.getByRole("tab", { name: "Thread" })).toHaveAttribute("aria-selected", "true");
  });

  it("folds a round someone went on from to the one they chose, first, until 2 more opens it", async () => {
    const { user } = await openThread();
    expect(answerNames("Ask a")).toEqual(["Look a2"]);
    expect(pill("Ask a")).toHaveAccessibleName("Show 2 more, Round 1");
    await user.click(pill("Ask a"));
    expect(answerNames("Ask a")).toEqual(["Look a2", "Look a1", "Look a3"]);
    expect(pill("Ask a")).toHaveAttribute("aria-expanded", "true");
    await user.click(pill("Ask a"));
    expect(answerNames("Ask a")).toEqual(["Look a2"]);
    expect(answerNames("Ask c")).toEqual(["Look c1", "Look c2"]);
    expect(within(askItem("Ask c")).queryByRole("button", { name: /^Show / })).toBeNull();
  });

  it("opens a round while its other variant is on the phone, which it can't fold away, and keeps it open after", async () => {
    const { user } = await openThread();
    await showView(user, "Variants");
    await user.click(row("1"));
    await showView(user, "Thread");
    expect(answerNames("Ask a")).toEqual(["Look a2", "Look a1", "Look a3"]);
    expect(pill("Ask a")).toHaveAttribute("aria-disabled", "true");
    await user.click(pill("Ask a"));
    await user.click(answer("Ask c", "Look c1"));
    expect(answerNames("Ask a")).toEqual(["Look a2", "Look a1", "Look a3"]);
  });

  it("isn't rewritten by looking back, and says when a send starts a new branch", async () => {
    const { user } = await openThread();
    expect(fromLine()).not.toHaveTextContent("starts a new branch");
    await user.click(answer("Ask b", "Look b1"));
    expect(askWords()).toEqual(["Ask a", "Ask b", "Ask c"]);
    expect(fromLine()).toHaveTextContent(/^Explore from Look b1.*·starts a new branch$/);
    await showView(user, "Variants");
    expect(fromLine()).not.toHaveTextContent("starts a new branch");
    await showView(user, "Thread");
    await user.click(answer("Ask c", "Look c2"));
    expect(fromLine()).not.toHaveTextContent("starts a new branch");
  });

  it("starts the phone's thread when it shows a variant off the path", async () => {
    const { user } = await openThread();
    await showView(user, "Variants");
    await user.click(row("1.1"));
    await showView(user, "Thread");
    expect(askWords()).toEqual(["Ask a", "Ask x"]);
    expect(answerNames("Ask a")).toEqual(["Look a3"]);
  });

  it("takes in an ask sent from an earlier answer, leaving out what came after, and folds where it grew from", async () => {
    const { user, source, publish } = await openThread();
    await user.click(pill("Ask a"));
    await user.click(answer("Ask a", "Look a1"));
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Bolder{Enter}");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ text: "Bolder", from: "a1" }));
    const sent = roundFrom("n", "a1", { text: "Newest", count: 2, seconds: null });
    act(() => publish({ ...workspaceOf([...ASKS, sent], "a1") }));
    expect(askWords()).toEqual(["Ask a", "Newest"]);
    expect(answerNames("Ask a")).toEqual(["Look a1"]);
    expect(askItem("Newest")).toHaveTextContent("1 of 2 ready");
  });

  it("takes in an ask from your current screen only while that's on the phone", async () => {
    const { user, publish } = await openThread();
    const other = roundFrom("o", "original", { text: "Newest" });
    act(() => publish(workspaceOf([...ASKS, other], "c1")));
    expect(askWords()).toEqual(["Ask a", "Ask b", "Ask c"]);
    await showView(user, "Variants");
    await user.click(screen.getByRole("treeitem", { name: /^Your current screen/ }));
    await showView(user, "Thread");
    const sent = roundFrom("s", "original", { text: "Newest" });
    act(() => publish(workspaceOf([...ASKS, other, sent], "original")));
    expect(askWords()).toEqual(["Newest"]);
  });

  it("opens a round in Variants from its number", async () => {
    const { user } = await openThread();
    await user.click(screen.getByRole("button", { name: "Round 1.2, show in Variants" }));
    expect(screen.getByRole("tab", { name: "Variants" })).toHaveAttribute("aria-selected", "true");
    expect(row("1.2")).toHaveAttribute("aria-selected", "true");
    expect(row("1.2")).toHaveFocus();
  });
});
