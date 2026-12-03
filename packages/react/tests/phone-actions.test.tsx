import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { coverToPicture, dragFrame, MIN_AREA_PX } from "../src/stage/marquee.js";
import { PictureFrame } from "../src/stage/picture-frame.js";
import { TOAST_MS } from "../src/ui/toast.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

const BRANCH = "design/dark-premium";
const saved = () => ({ ...acmeSnapshot(), saved: { dark: BRANCH }, undoableSave: "dark" });
/** The toast, while it shows. */
const toast = () => screen.queryByRole("button", { name: "Dismiss" })?.parentElement ?? null;
const saveButton = (name: string) => within(preview()).getByRole("button", { name });

describe("Save as branch", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says in a toast which branch a variant was just saved as, and marks its card", async () => {
    const { publish, user } = renderWorkspace();
    expect(toast()).toBeNull();
    expect(card("Dark premium")).not.toHaveAccessibleName(/saved as branch/i);
    act(() => publish(saved()));
    const region = screen.getByText(/^✓ Saved as branch$/);
    expect(region).toHaveTextContent(`✓ Saved as branch ${BRANCH}`);
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(preview().compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card("Dark premium")).toHaveAccessibleName(/saved as branch/i);
    expect(card("Warm minimal")).not.toHaveAccessibleName(/saved as branch/i);
    expect(document.body).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(toast()).toBeNull();
    // One live region stays on the page, so a screen reader hears each note put into it.
    expect(region).toBeEmptyDOMElement();
    act(() => publish({ ...saved(), saved: { dark: BRANCH, minimal: "design/warm-minimal" } }));
    expect(region).toHaveTextContent("✓ Saved as branch design/warm-minimal");
  });

  it("undoes from the toast: the branch is removed, or the toast says why it wasn't", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    act(() => publish(saved()));
    source.undoUse.mockResolvedValueOnce({ ok: false, reason: `${BRANCH} is checked out.` });
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(source.undoUse).toHaveBeenCalledWith("dark");
    expect(toast()).toHaveTextContent(/^design\/dark-premium is checked out\.$/);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(saveButton("Copy branch")).toBeVisible();

    act(() => publish(acmeSnapshot()));
    act(() => publish(saved()));
    source.undoUse.mockClear();
    await user.dblClick(screen.getByRole("button", { name: "Undo" }));
    expect(source.undoUse).toHaveBeenCalledTimes(1);
    act(() => publish(acmeSnapshot()));
    expect(toast()).toHaveTextContent(/^Branch removed$/);
    expect(saveButton("Save as branch")).toBeVisible();
    expect(card("Dark premium")).not.toHaveAccessibleName(/saved as branch/i);
  });

  it("puts the keyboard back on the button above the phone after Undo or ✕ from the toast", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    act(() => publish(saved()));
    act(() => screen.getByRole("button", { name: "Undo" }).focus());
    await user.keyboard("{Enter}");
    expect(saveButton("Copy branch")).toHaveFocus();
    act(() => publish(acmeSnapshot()));
    expect(saveButton("Save as branch")).toHaveFocus();
    // Once only: the keyboard stays wherever it goes next, while "Branch removed" still shows.
    act(() => saveButton("Save as branch").blur());
    act(() => publish({ ...acmeSnapshot(), error: "Something else" }));
    expect(toast()).toHaveTextContent("Branch removed");
    expect(document.body).toHaveFocus();

    act(() => publish(saved()));
    act(() => screen.getByRole("button", { name: "Dismiss" }).focus());
    await user.keyboard("{Enter}");
    expect(toast()).toBeNull();
    expect(saveButton("Copy branch")).toHaveFocus();
  });

  it("offers no Undo for a save that can't be taken back, as one made for a pull request", () => {
    const { publish } = renderWorkspace();
    act(() => publish({ ...saved(), undoableSave: null }));
    expect(toast()).toHaveTextContent(`✓ Saved as branch ${BRANCH}`);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("shows a saved variant's Copy branch, and no toast, when the page opens", async () => {
    const { user } = renderWorkspace(fakeSource(saved()));
    expect(toast()).toBeNull();
    await user.click(card("Dark premium"));
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValueOnce();
    const copy = within(preview()).getByRole("button", { name: /^Copy branch/ });
    await user.click(copy);
    expect(writeText).toHaveBeenCalledWith(BRANCH);
    expect(await within(preview()).findByRole("button", { name: "Copied" })).toBe(copy);
    writeText.mockRejectedValueOnce(new Error("denied"));
    await user.click(copy);
    expect(await within(preview()).findByRole("button", { name: "Can’t copy" })).toBe(copy);
    await user.click(card("Warm minimal"));
    expect(saveButton("Save as branch")).toBeVisible();
  });

  it("takes the toast away after a while, but not while it's pointed at or focused", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { publish } = renderWorkspace();
    act(() => publish(saved()));
    const shown = screen.getByText(/^✓ Saved as branch$/);
    fireEvent.pointerEnter(shown);
    act(() => vi.advanceTimersByTime(TOAST_MS * 2));
    expect(toast()).toBeVisible();
    fireEvent.pointerLeave(shown);
    act(() => screen.getByRole("button", { name: "Dismiss" }).focus());
    act(() => vi.advanceTimersByTime(TOAST_MS * 2));
    expect(toast()).toBeVisible();
    act(() => screen.getByRole("button", { name: "Dismiss" }).blur());
    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(toast()).toBeVisible();
    act(() => vi.advanceTimersByTime(1));
    expect(toast()).toBeNull();
  });

  it("dismisses the toast on Escape, from anywhere once nothing else is left for Escape to leave", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    act(() => publish(saved()));
    await user.keyboard("{Escape}");
    expect(toast()).toHaveTextContent(BRANCH);
    expect(screen.queryByRole("button", { name: "Deselect Plans" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(toast()).toBeNull();

    act(() => publish(acmeSnapshot()));
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    act(() => publish(saved()));
    act(() => screen.getByRole("button", { name: "Dismiss" }).focus());
    await user.keyboard("{Escape}");
    expect(toast()).toBeNull();
    expect(screen.getByRole("button", { name: "Deselect Plans" })).toBeVisible();
  });
});

describe("dragging out an area", () => {
  const shown = { width: 200, height: 400 };

  it("turns a drag in any direction into a frame of the screenshot", () => {
    expect(dragFrame({ x: 150, y: 300 }, { x: 50, y: 100 }, shown)).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.5,
    });
  });

  it("clamps a drag that leaves the screenshot to its edges", () => {
    expect(dragFrame({ x: -40, y: 360 }, { x: 100, y: 520 }, shown)).toEqual({
      x: 0,
      y: 0.9,
      width: 0.5,
      height: 0.1,
    });
  });

  it("maps a frame of the screen to the screenshot cropped to cover it", () => {
    // A 400×800 screenshot covering a 200×300 screen: scaled by ½ to 200×400, its top and bottom 50px cut off.
    const frame = { x: 0, y: 0, width: 1, height: 1 / 3 };
    const mapped = coverToPicture(frame, { width: 200, height: 300 }, { width: 400, height: 800 });
    expect(mapped.x).toBe(0);
    expect(mapped.y).toBeCloseTo(0.125);
    expect(mapped.width).toBe(1);
    expect(mapped.height).toBeCloseTo(0.25);
  });

  it("ignores an area smaller than the minimum either way", () => {
    expect(dragFrame({ x: 10, y: 10 }, { x: 10 + MIN_AREA_PX - 1, y: 200 }, shown)).toBeNull();
    expect(dragFrame({ x: 10, y: 10 }, { x: 200, y: 10 + MIN_AREA_PX - 1 }, shown)).toBeNull();
    expect(dragFrame({ x: 190, y: 10 }, { x: 300, y: 200 }, shown)).toBeNull();
  });
});

describe("an outline on a screenshot cropped to cover the screen", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lays the outlines over the picture as it shows, with the picture's own shape", async () => {
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 400;
        naturalHeight = 800;
        onload: (() => void) | null = null;
        set src(_src: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    render(
      <PictureFrame src="/tall.png">
        <span data-testid="outline" />
      </PictureFrame>,
    );
    const frame = screen.getByTestId("outline").parentElement;
    await vi.waitFor(() => expect(frame).toHaveStyle({ aspectRatio: "0.5" }));
    expect(frame).toHaveClass("min-w-full", "min-h-full");
  });
});
