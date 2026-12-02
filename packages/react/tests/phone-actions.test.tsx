import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { coverToPicture, dragFrame, MIN_AREA_PX } from "../src/stage/marquee.js";
import { PictureFrame } from "../src/stage/picture-frame.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

const BRANCH = "design/dark-premium";
const saved = () => ({ ...acmeSnapshot(), saved: { dark: BRANCH } });

describe("Save as branch", () => {
  it("marks a saved variant's card, and copies its branch from the one copy button, or says it can't", async () => {
    const { user } = renderWorkspace(fakeSource(saved()));
    expect(card("Warm minimal").parentElement).not.toHaveTextContent("Saved as branch");
    expect(card("Dark premium").parentElement).toHaveTextContent("Saved as branch");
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
    expect(within(preview()).getByRole("button", { name: "Save as branch" })).toBeVisible();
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
