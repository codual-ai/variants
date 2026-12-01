import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { lockChip } from "./helpers/ask-chips.js";
import { card, renderWorkspace } from "./helpers/render.js";

describe("Concept as a locked aspect", () => {
  it("locks the design direction from the lock settings", async () => {
    const { source, user } = renderWorkspace();
    await user.click(lockChip());
    const concept = screen.getByRole("switch", { name: /^Design direction/ });
    expect(concept).not.toBeChecked();
    await user.click(concept);
    expect(source.fix).toHaveBeenLastCalledWith("concept", true);
  });

  it("says a locked design direction was kept, in the variant's details", async () => {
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
