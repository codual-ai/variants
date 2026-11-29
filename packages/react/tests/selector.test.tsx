import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { stackOrder } from "../src/stage/stack-order.js";
import type { Region } from "../src/types.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { renderWorkspace } from "./helpers/render.js";

const area: Region = {
  id: "area-2",
  label: null,
  rect: { x: 0.1, y: 0.62, width: 0.3, height: 0.1 },
  inCode: false,
};

/** The acme workspace with an unnamed area inside Plans, on the original's preview. */
function renderWithArea() {
  const snapshot = acmeSnapshot();
  const original = snapshot.details.original!;
  const ios = original.screens.ios![0]!;
  const withArea = { ...ios, regions: [...ios.regions, area] };
  return renderWorkspace(
    fakeSource({
      ...snapshot,
      details: { ...snapshot.details, original: { ...original, screens: { ios: [withArea] } } },
    }),
  );
}

const preview = () => screen.getByRole("region", { name: "Preview" });
const changesLine = () =>
  within(screen.getByRole("form", { name: "Ask for variants" }))
    .getByText("Changes:")
    .closest("p");

describe("selecting on the screen", () => {
  it("draws the smallest region last, so the pointer lands on the smallest one under it", () => {
    const whole = { rect: { x: 0, y: 0, width: 1, height: 1 } };
    const button = { rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.1 } };
    const card = { rect: { x: 0, y: 0, width: 0.5, height: 0.5 } };
    expect(stackOrder([button, whole, card])).toEqual([whole, card, button]);
  });

  it("keeps the screen's order for regions the same size, so the last card of a fanned hand stays on top", () => {
    const cards = [0, 0.1, 0.2].map((x, index) => ({
      rect: { x, y: 0.7, width: 0.25 + index * 0.001, height: 0.16 },
    }));
    expect(stackOrder(cards)).toEqual(cards);
  });

  it("explains how to select while the Selector is on, and outlines the smallest part on top", async () => {
    const { user } = renderWithArea();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    expect(within(preview()).getByText("Click a section, or drag to select an area.")).toBeVisible();
    const buttons = within(preview()).getAllByRole("button", { name: /^Select / });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Select Plans",
      "Select Bottom left area",
    ]);
  });

  it("shows a selected area in the ask box as its picture, named only when the name is clear", async () => {
    const { user } = renderWithArea();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(within(preview()).getByRole("button", { name: "Select Bottom left area" }));
    expect(within(changesLine()!).getByText("Selected area")).toHaveClass("sr-only");
    expect(changesLine()?.querySelector("img")).not.toBeNull();
    expect(within(changesLine()!).queryByText("area-2")).not.toBeInTheDocument();
  });

  it("asks about an area as the whole screen, saying which area may change", async () => {
    const { source, user } = renderWithArea();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(within(preview()).getByRole("button", { name: "Select Bottom left area" }));
    await user.type(screen.getByRole("textbox", { name: "Your ask" }), "Bigger{Enter}");
    await waitFor(() => expect(source.ask).toHaveBeenCalled());
    const request = source.ask.mock.calls[0]?.[0];
    expect(request?.selection).toEqual({ kind: "screen", screen: "paywall" });
    expect(request?.text).toMatch(
      /^Bigger\n\nChange only what's in this area of the screen: 10% from the left and 62% from the top/,
    );
  });

  it("says when a click on the phone hits no section, while some are only in the list", async () => {
    const snapshot = acmeSnapshot();
    const original = snapshot.details.original!;
    const ios = original.screens.ios![0]!;
    const listed = { id: "header", label: "Header", rect: null, inCode: true };
    const regions = [...ios.regions, listed];
    const { user } = renderWorkspace(
      fakeSource({
        ...snapshot,
        details: { ...snapshot.details, original: { ...original, screens: { ios: [{ ...ios, regions }] } } },
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    const phone = preview().querySelector<HTMLElement>(".cursor-crosshair");
    expect(phone).not.toBeNull();
    await user.click(phone!);
    expect(within(preview()).getByRole("status")).toHaveTextContent(
      "No section there. Pick one from the list.",
    );
    expect(within(preview()).queryByRole("list", { name: "Sections" })).not.toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Sections" })).toBeVisible();
  });

  it("turns the Selector off when a control in the ask box is used", async () => {
    const { user } = renderWithArea();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Add image" }));
    expect(screen.getByRole("button", { name: /^Selector/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("clears the selected part with Escape once the Selector is off", async () => {
    const { user } = renderWithArea();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(within(preview()).getByRole("button", { name: "Select Plans" }));
    expect(changesLine()).toHaveTextContent(/^Changes: Plans/);
    await user.keyboard("{Escape}");
    expect(changesLine()).toHaveTextContent(/^Changes: Whole screen/);
  });
});
