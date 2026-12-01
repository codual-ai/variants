import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { coverToPicture, dragFrame, MIN_AREA_PX } from "../src/stage/marquee.js";
import { PictureFrame } from "../src/stage/picture-frame.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

describe("Apply to code", () => {
  it("says applying replaces another even when it was refused or has no preview", async () => {
    const used = { variant: "dark", diffUrl: "#dark", files: 1, canUndo: true };
    const snapshot = { ...acmeSnapshot(), used };
    const { source, publish, user } = renderWorkspace(fakeSource(snapshot));
    source.use.mockResolvedValue({ ok: false, reason: "Commit or stash them first." });
    await user.click(card("Warm minimal"));
    await user.click(within(preview()).getByRole("button", { name: "Apply to code" }));
    expect(await within(preview()).findByRole("alert")).toHaveTextContent("Commit or stash them first.");
    expect(preview()).toHaveTextContent("Replaces Dark premium, applied earlier");

    const failed = { phase: "failed", reason: "The simulator took too long" } as const;
    const minimal = { ...snapshot.details.minimal!, screens: {}, preview: failed };
    act(() => publish({ ...snapshot, details: { ...snapshot.details, minimal } }));
    expect(preview()).toHaveTextContent("No preview");
    expect(preview()).toHaveTextContent("Replaces Dark premium, applied earlier");
  });

  it("says applying replaces the variant already in your code, and says so after", async () => {
    const used = { variant: "dark", diffUrl: "#dark", files: 1, canUndo: true };
    const { publish, user } = renderWorkspace(fakeSource({ ...acmeSnapshot(), used }));
    await user.click(card("Warm minimal"));
    expect(preview()).toHaveTextContent("Replaces Dark premium, applied earlier");
    act(() =>
      publish({
        ...acmeSnapshot(),
        used: { variant: "minimal", diffUrl: "#minimal", replaced: "dark", canUndo: true },
      }),
    );
    expect(within(preview()).getByRole("status")).toHaveTextContent(
      "Warm minimal is now in your codeReplaces Dark premium, applied earlier",
    );
    expect(within(preview()).getByRole("button", { name: "Undo" })).toBeVisible();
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
