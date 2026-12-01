import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FindInspiration, ShownFind } from "../src/types.js";
import { fakeSource } from "./helpers/acme.js";
import { renderWorkspace } from "./helpers/render.js";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(16).fill(0)]);
const PNG_BASE64 = btoa(String.fromCharCode(...PNG));

const deck = (n: number, hasImage = n !== 5): ShownFind => ({
  title: `Card deck ${n}`,
  url: `https://www.example${n}.com/deck`,
  why: `Borrow border ${n}.`,
  ...(hasImage && { image: `/api/finds/${n}.png` }),
});
const finds = [1, 2, 3, 4, 5].map((n) => deck(n));

function renderWithFind(find: FindInspiration) {
  const fake = fakeSource();
  const source = { ...fake.source, find: vi.fn(find), clearFinds: vi.fn() };
  return { ...renderWorkspace({ ...fake, source }), find: source.find, clearFinds: source.clearFinds };
}

/** The host's saved pictures: each find's is a png, unless `fails`. */
function servePictures(fails = false) {
  const fetch = vi.fn(async () => {
    if (fails) throw new Error("Gone.");
    return { ok: true, blob: async () => new Blob([PNG], { type: "image/png" }) };
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

type User = ReturnType<typeof renderWorkspace>["user"];

const gallery = () => screen.getByRole("region", { name: "Inspiration" });
const heart = (n: number) => screen.getByRole("button", { name: `Add Card deck ${n} as a reference` });
const chips = () => within(screen.getByRole("list", { name: "References" })).getAllByRole("listitem");

async function search(user: User, query = "calm onboarding screens") {
  await user.click(screen.getByRole("button", { name: "Find inspiration" }));
  const field = screen.getByRole("textbox", { name: "What to find" });
  await user.clear(field);
  await user.type(field, `${query}{Enter}`);
}

describe("find inspiration", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens a board over the phone, picture first, with a title card when there's none", async () => {
    const { user, find } = renderWithFind(async () => finds);
    await user.click(screen.getByRole("button", { name: "Find inspiration" }));
    expect(screen.getByRole("textbox", { name: "What to find" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Find" })).toBeDisabled();
    expect(screen.queryByRole("region", { name: "Preview" })).not.toBeInTheDocument();
    expect(screen.getByRole("tree", { name: "Rounds" })).toBeVisible();
    expect(screen.getByRole("form", { name: "Ask for variants" })).toBeVisible();

    await user.type(screen.getByRole("textbox", { name: "What to find" }), "calm onboarding screens");
    await user.click(screen.getByRole("button", { name: "Find" }));
    expect(find).toHaveBeenCalledWith("calm onboarding screens", expect.any(AbortSignal), undefined);
    const board = await screen.findByRole("list", { name: "Finds" });
    expect(within(board).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("status")).toHaveTextContent("Found 5 examples.");
    expect(screen.getByRole("button", { name: "Find" })).toBeDisabled();
    expect(board.querySelectorAll("img")).toHaveLength(4);
    expect(board.querySelector("img")).toHaveAttribute("src", "/api/finds/1.png");
    fireEvent.error(board.querySelector("img")!);
    expect(board.querySelectorAll("img")).toHaveLength(3);
    expect(within(board).getAllByText("Card deck 5")[0]).toBeInTheDocument();
    const link = within(board).getByRole("link", { name: "example1.com" });
    expect(link).toHaveAttribute("href", "https://www.example1.com/deck");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("adds a find's picture to the ask with ♥, credited to its page, and stops at 4", async () => {
    servePictures();
    const { user, source } = renderWithFind(async () => finds);
    await search(user);
    await screen.findByRole("list", { name: "Finds" });
    expect(gallery()).not.toHaveTextContent("in the ask");

    await user.click(heart(1));
    await waitFor(() => expect(gallery()).toHaveTextContent("1 in the ask"));
    expect(heart(1)).toHaveAttribute("aria-pressed", "true");
    expect(chips()[0]).toHaveTextContent("example1.com");
    expect(within(chips()[0]!).getByRole("img", { name: "Reference 1" })).toBeInTheDocument();
    await user.click(heart(1));
    expect(heart(1)).toHaveAttribute("aria-pressed", "false");

    for (const n of [1, 2, 3, 4]) await user.click(heart(n));
    await waitFor(() => expect(gallery()).toHaveTextContent("4 in the ask"));
    expect(heart(5)).toHaveAttribute("aria-disabled", "true");
    await user.click(heart(5));
    expect(chips()).toHaveLength(4);

    await user.click(screen.getByRole("button", { name: "Close inspiration" }));
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Like these{Enter}");
    expect(vi.mocked(source.ask).mock.calls[0]?.[0].references).toEqual(
      [1, 2, 3, 4].map((n) => ({ kind: "image", data: PNG_BASE64, source: deck(n).url })),
    );
  }, 15_000);

  it("adds a link when the picture can't be added, saying so, and a link for a find without one", async () => {
    servePictures(true);
    const { user } = renderWithFind(async () => finds);
    await search(user);
    await user.click(await screen.findByRole("button", { name: "Add Card deck 1 as a reference" }));
    await waitFor(() => expect(chips()[0]).toHaveTextContent("example1.com· Saved as a link"));
    await user.click(heart(5));
    await waitFor(() => expect(chips()).toHaveLength(2));
    expect(chips()[1]).toHaveTextContent("example5.com");
    expect(chips()[1]).not.toHaveTextContent("Saved as a link");
  });

  it("previews a find larger, with its why and ♥, and Escape closes only the preview", async () => {
    servePictures();
    const { user } = renderWithFind(async () => finds);
    await search(user);
    await user.click(await screen.findByRole("button", { name: "Card deck 2" }));
    const preview = screen.getByRole("dialog", { name: "Card deck 2" });
    expect(preview).toHaveAccessibleDescription("Borrow border 2.");
    expect(within(preview).getByRole("link", { name: "example2.com" })).toHaveAttribute(
      "href",
      "https://www.example2.com/deck",
    );
    const add = within(preview).getByRole("button", { name: "Add as a reference" });
    await user.click(add);
    await waitFor(() => expect(add).not.toHaveAttribute("aria-busy"));
    expect(add).toHaveAttribute("aria-pressed", "true");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Card deck 2" })).toHaveFocus());
    expect(gallery()).toBeInTheDocument();
  });

  it("finds more like the liked ones, pinned at the top, skipping every page shown", async () => {
    servePictures();
    const more = [6, 7].map((n) => deck(n));
    const { user, find } = renderWithFind(async (_query, _signal, steer) => (steer ? more : finds));
    await search(user);
    await screen.findByRole("list", { name: "Finds" });
    await user.click(heart(2));
    await waitFor(() => expect(heart(2)).toHaveAttribute("aria-pressed", "true"));

    await user.click(screen.getByRole("button", { name: "Find more" }));
    expect(find).toHaveBeenLastCalledWith("calm onboarding screens", expect.any(AbortSignal), {
      seen: finds.map((each) => each.url),
      liked: [deck(2)],
    });
    await waitFor(() =>
      expect(
        within(screen.getByRole("list", { name: "Finds" }))
          .getAllByRole("listitem")
          .map((item) => within(item).getByRole("button", { name: /^Card deck \d$/ }).textContent),
      ).toEqual(["Card deck 2", "Card deck 6", "Card deck 7"]),
    );

    await user.click(screen.getByRole("button", { name: "Find more" }));
    expect(find.mock.lastCall?.[2]?.seen).toEqual([...finds, ...more].map((each) => each.url));
  });

  it("skips only the newest pages that keep Find more's request well under the host's limit", async () => {
    const many = Array.from({ length: 40 }, (_, n) => ({
      ...deck(n),
      url: `https://example.com/${"a".repeat(2_000)}/${n}`,
    }));
    const { user, find } = renderWithFind(async () => many);
    await search(user);
    await screen.findByRole("list", { name: "Finds" });
    await user.click(screen.getByRole("button", { name: "Find more" }));
    const seen = find.mock.lastCall?.[2]?.seen ?? [];
    expect(seen.length).toBeGreaterThan(10);
    expect(seen.length).toBeLessThan(many.length);
    expect(seen).toEqual(many.slice(-seen.length).map((each) => each.url));
    expect(JSON.stringify(find.mock.lastCall?.[2]).length).toBeLessThan(48_000);
  });

  it("waits for a liked picture still on its way: the ask can't be sent, and Find more keeps it", async () => {
    let release = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, blob: async () => new Blob([PNG], { type: "image/png" }) });
          }),
      ),
    );
    const { user, find } = renderWithFind(async () => finds);
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Like this");
    await search(user);
    await user.click(await screen.findByRole("button", { name: "Add Card deck 3 as a reference" }));
    expect(heart(3)).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Find more" }));
    expect(find.mock.lastCall?.[2]?.liked).toEqual([deck(3)]);
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: "Ask" })).toBeEnabled());
    expect(chips()).toHaveLength(1);
  });

  it("closes with ✕ or Escape, back to the ✨ button, letting go of the finds", async () => {
    const { user, clearFinds } = renderWithFind(async () => finds);
    await search(user);
    await screen.findByRole("list", { name: "Finds" });
    await user.click(screen.getByRole("button", { name: "Close inspiration" }));
    expect(screen.queryByRole("region", { name: "Inspiration" })).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Variants" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Find inspiration" })).toHaveFocus();
    expect(clearFinds).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Find inspiration" }));
    expect(screen.getByRole("textbox", { name: "What to find" })).toHaveValue("calm onboarding screens");
    expect(screen.queryByRole("list", { name: "Finds" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find" })).toBeEnabled();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Inspiration" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find inspiration" })).toHaveFocus();
  });

  it("says it's searching and cancels, says when nothing was found, and when the agent failed", async () => {
    const answers: ((finds: ShownFind[] | Error) => void)[] = [];
    const { user, find, clearFinds } = renderWithFind(
      () =>
        new Promise((resolve, reject) =>
          answers.push((answer) => (answer instanceof Error ? reject(answer) : resolve(answer))),
        ),
    );
    await search(user);
    expect(screen.getByRole("status")).toHaveTextContent("Finding inspiration…");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(find.mock.calls[0]?.[1].aborted).toBe(true);
    expect(clearFinds).toHaveBeenCalled();
    expect(screen.queryByText("Finding inspiration…")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "What to find" })).toHaveFocus();

    await user.type(screen.getByRole("textbox", { name: "What to find" }), "{Enter}");
    answers[1]?.([]);
    expect(
      await screen.findByText("Your coding agent found nothing for that. Try different words."),
    ).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Your coding agent found nothing for that.");

    await user.type(screen.getByRole("textbox", { name: "What to find" }), " again{Enter}");
    answers[2]?.(new Error("codex couldn't search."));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your coding agent couldn’t search the web just now. Try again in a moment.",
    );
    await user.click(screen.getByRole("button", { name: "Close inspiration" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ends selecting a section, and turns the Selector and its S off, while the gallery is open", async () => {
    const { user } = renderWithFind(async () => finds);
    const selector = () => screen.getByRole("button", { name: /^Selector/ });
    await user.click(selector());
    await user.click(screen.getByRole("button", { name: "Find inspiration" }));
    expect(selector()).toHaveAttribute("aria-pressed", "false");
    expect(selector()).toBeDisabled();
    screen.getByRole("button", { name: "Close inspiration" }).focus();
    await user.keyboard("s");
    expect(selector()).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Close inspiration" }));
    expect(selector()).toBeEnabled();
  });

  it("isn't offered when the source can't search", () => {
    renderWorkspace();
    expect(screen.queryByRole("button", { name: "Find inspiration" })).not.toBeInTheDocument();
  });
});
