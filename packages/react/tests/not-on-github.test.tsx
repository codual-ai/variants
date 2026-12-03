import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

/** The sample project, on GitHub or not, changed by `changes`. */
function project(github: VariantsSnapshot["project"]["github"], changes: Partial<VariantsSnapshot> = {}) {
  const snapshot = acmeSnapshot();
  return { ...snapshot, project: { ...snapshot.project, github }, ...changes };
}
const mainButton = (name: string) => within(preview()).getByRole("button", { name });

describe("a project that isn't on GitHub", () => {
  it("saves as a branch as before, and its button's tooltip says why there is no pull request", async () => {
    const reason = "This project has no origin remote.";
    const { publish, user } = renderWorkspace(fakeSource(project({ ok: false, reason })));
    await user.click(card("Dark premium"));
    await user.hover(mainButton("Save as branch"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      `${reason} The design is saved as a branch on this computer instead.`,
    );
    const saved = { saved: { dark: "design/dark-premium" }, undoableSave: "dark" };
    act(() => publish(project({ ok: false, reason }, saved)));
    expect(mainButton("Copy branch")).toBeVisible();
    expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
  });

  it("saves as a branch until it is known whether the project is on GitHub", async () => {
    const { user } = renderWorkspace(fakeSource(project(null)));
    await user.click(card("Dark premium"));
    await user.hover(mainButton("Save as branch"));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
