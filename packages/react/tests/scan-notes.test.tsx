import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { renderWorkspace } from "./helpers/render.js";

const NOTE = "Variance can't read this screen's layout yet (FeedView.swift line 120).";

describe("what Variance couldn't read", () => {
  it("says where it stopped reading the layout when the Selector has no parts", async () => {
    const snapshot = acmeSnapshot();
    const original = snapshot.details.original!;
    const ios = { ...original.screens.ios![0]!, regions: [], layoutNote: NOTE };
    const { user } = renderWorkspace(
      fakeSource({
        ...snapshot,
        details: { ...snapshot.details, original: { ...original, screens: { ios: [ios] } } },
      }),
    );
    expect(screen.queryByText(NOTE)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Selector" }));
    expect(screen.getByRole("status")).toHaveTextContent(NOTE);
  });

  it("notes in the screen picker that some screens weren't scanned", async () => {
    const snapshot = acmeSnapshot();
    const unscanned = "Some screens are missing: the project is too large to read in full";
    const { user } = renderWorkspace(
      fakeSource({ ...snapshot, project: { ...snapshot.project, unscanned } }),
    );
    await user.click(screen.getByRole("button", { name: /^Paywall/ }));
    expect(screen.getByText(unscanned)).toBeVisible();
  });
});
