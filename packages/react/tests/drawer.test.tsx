import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acmeSnapshot } from "./helpers/acme.js";
import { renderWorkspace } from "./helpers/render.js";

const WIDE = 1440;
const NARROW = 1100;
const setWidth = (width: number) =>
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });

/** Places every variant card below the tree's view, so revealing one has to scroll. */
function cardsBelowTheFold() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const top = this.dataset.variant === undefined ? 0 : 900;
    return { top, bottom: top + 200, left: 0, right: 100, width: 100, height: 200, x: 0, y: top } as DOMRect;
  });
}

describe("VarianceWorkspace variants drawer", () => {
  beforeEach(() => setWidth(NARROW));
  afterEach(() => {
    setWidth(WIDE);
    vi.restoreAllMocks();
  });

  it("opens the tree as a drawer from the top bar, and closes it with Escape or its close button", async () => {
    const { user } = renderWorkspace();
    expect(screen.queryByRole("list", { name: "Variants tree" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Variants" }));
    const drawer = screen.getByRole("dialog", { name: "Variants" });
    expect(within(drawer).getByRole("list", { name: "Variants tree" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Variants" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Variants" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Variants" }));
    await user.click(screen.getByRole("button", { name: "Close variants" }));
    expect(screen.queryByRole("dialog", { name: "Variants" })).not.toBeInTheDocument();
  });

  it("scrolls the previewed card into view when the drawer opens", async () => {
    cardsBelowTheFold();
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Variants" }));
    const tree = within(screen.getByRole("dialog", { name: "Variants" })).getByRole("list", {
      name: "Variants tree",
    });
    const scroller = tree.closest<HTMLElement>(".overflow-auto");
    expect(scroller?.scrollTop).toBeGreaterThan(0);
  });
});

describe("VarianceWorkspace variants drawer across widths", () => {
  afterEach(() => setWidth(WIDE));

  it("doesn't reopen the drawer after the window widens and narrows again", async () => {
    setWidth(NARROW);
    const { user, publish } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Variants" }));
    setWidth(WIDE);
    act(() => publish(acmeSnapshot()));
    expect(screen.queryByRole("dialog", { name: "Variants" })).not.toBeInTheDocument();
    setWidth(NARROW);
    act(() => publish(acmeSnapshot()));
    expect(screen.queryByRole("dialog", { name: "Variants" })).not.toBeInTheDocument();
  });
});

describe("VarianceWorkspace variants column", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the tree as a column when wide, with the previewed card scrolled into view", () => {
    cardsBelowTheFold();
    renderWorkspace();
    expect(screen.queryByRole("button", { name: "Variants" })).not.toBeInTheDocument();
    const scroller = screen
      .getByRole("list", { name: "Variants tree" })
      .closest<HTMLElement>(".overflow-auto");
    expect(scroller?.scrollTop).toBeGreaterThan(0);
  });
});
