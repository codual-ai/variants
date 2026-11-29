import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ASPECTS } from "../src/fixed.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, continueFrom, renderWorkspace } from "./helpers/render.js";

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
    await continueFrom(user, "Dark premium");
    expect(screen.queryByRole("button", { name: "New looks" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Design directions" }));
    expect(source.ask).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(source.ask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        quickAsk: "new-concepts",
        keep: { concept: false, layout: false, look: true, text: false, journey: true },
      }),
    );
  });

  it("says a fixed design direction was kept, in the variant's details", async () => {
    const snapshot = acmeSnapshot();
    const keep = { concept: true, layout: false, look: false, text: true, journey: true };
    const asks = snapshot.asks.map((ask) => ({ ...ask, keep }));
    const { user } = renderWorkspace(fakeSource({ ...snapshot, asks }));
    await user.click(card("Dark premium"));
    expect(screen.getByRole("complementary", { name: "Details" })).toHaveTextContent(
      "Kept your design direction, text and journey",
    );
  });
});
