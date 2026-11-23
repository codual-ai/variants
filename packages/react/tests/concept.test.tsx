import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ASPECTS } from "../src/fixed.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

describe("Concept as a Fixed aspect", () => {
  it("lists Design direction first in Fixed, worded for the selection", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    const concept = screen.getByRole("switch", { name: /^Design direction/ });
    expect(within(screen.getByRole("dialog", { name: "Fixed" })).getAllByRole("switch")[0]).toBe(concept);
    expect(concept).toHaveTextContent("The design approach for this screen");
    expect(concept).not.toBeChecked();
    await user.click(concept);
    expect(source.fix).toHaveBeenLastCalledWith("concept", true);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    expect(screen.getByRole("switch", { name: /^Design direction/ })).toHaveTextContent("for this section");
    expect(ASPECTS.concept.description("flow")).toBe("The design approach for this flow");
  });

  it("offers design directions, or more like this, on the selected variant", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    expect(screen.queryByRole("button", { name: "New looks" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Design directions" }));
    expect(source.ask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        quickAsk: "new-concepts",
        keep: { concept: false, layout: false, look: true, text: false, journey: true },
      }),
    );
  });

  it("offers the same two quick asks for a flow", async () => {
    const { source, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("radio", { name: "Flow" }));
    expect(screen.getByRole("button", { name: "Design directions" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "More like this" }));
    expect(source.ask).toHaveBeenLastCalledWith(
      expect.objectContaining({ quickAsk: "new-designs", text: "More like this" }),
    );
  });

  it("says a fixed design direction is unchanged in the ask's receipt", () => {
    const snapshot = acmeSnapshot();
    const keep = { concept: true, layout: false, look: false, text: true, journey: true };
    const asks = snapshot.asks.map((ask) => ({ ...ask, keep }));
    renderWorkspace(fakeSource({ ...snapshot, asks }));
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    expect(entry).toHaveTextContent("Your design direction, text and journey are unchanged");
  });
});
