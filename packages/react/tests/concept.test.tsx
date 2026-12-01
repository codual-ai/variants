import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { lockChip } from "./helpers/ask-chips.js";
import { renderWorkspace } from "./helpers/render.js";

describe("Concept as a locked aspect", () => {
  it("locks the design direction from the lock settings", async () => {
    const { source, user } = renderWorkspace();
    await user.click(lockChip());
    const concept = screen.getByRole("switch", { name: /^Design direction/ });
    expect(concept).not.toBeChecked();
    await user.click(concept);
    expect(source.fix).toHaveBeenLastCalledWith("concept", true);
  });
});
