import { act, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { shownDesign, useVariantsModel, VariantsPanel, type VariantsSource } from "../src/index.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card } from "./helpers/render.js";

/** A host that draws its own phone beside the panel, with its own control in the ask box. */
function Host({ source }: { readonly source: VariantsSource }) {
  const model = useVariantsModel(source);
  const design = shownDesign(model);
  return (
    <>
      <VariantsPanel model={model} accessory={<button type="button">Design</button>} />
      {design !== null && (
        <section aria-label="Host phone">
          <h2>{design.name}</h2>
          {design.isCurrentScreen && <p>Your code</p>}
          {design.isStarred && <p>Starred</p>}
          <p>Preview {design.status.kind}</p>
          {design.image !== null && <img src={design.image.src} alt={design.name} />}
        </section>
      )}
    </>
  );
}

const hostPhone = () => screen.getByRole("region", { name: "Host phone" });

describe("the panel on its own", () => {
  it("lists the rounds, with the host's control in the ask box, and tells the host what's on the phone", async () => {
    const { source } = fakeSource({ ...acmeSnapshot(), starred: ["dark"] });
    const user = userEvent.setup();
    // It can search, but the panel has no gallery to show what it finds.
    render(<Host source={{ ...source, find: vi.fn(async () => []) }} />);
    const askBox = screen.getByRole("form", { name: "Ask for variants" });
    expect(within(askBox).getByRole("button", { name: "Design" })).toBeInTheDocument();
    expect(hostPhone()).toHaveTextContent("Paywall");
    expect(hostPhone()).toHaveTextContent("Your code");

    await user.click(card("Dark premium"));
    expect(source.pick).toHaveBeenLastCalledWith("paywall", "dark");
    expect(within(hostPhone()).getByRole("heading")).toHaveTextContent("Dark premium");
    expect(hostPhone()).toHaveTextContent("Starred");
    expect(hostPhone()).not.toHaveTextContent("Your code");
    expect(hostPhone()).toHaveTextContent("Preview ready");
    expect(within(askBox).queryByRole("button", { name: "Find inspiration" })).not.toBeInTheDocument();
    expect(within(hostPhone()).getByRole("img", { name: "Dark premium" })).toHaveAttribute(
      "src",
      "/Dark premium.jpg",
    );
  });

  it("keeps its tab while the tree is empty for a moment", async () => {
    const { source, publish } = fakeSource();
    const user = userEvent.setup();
    render(<Host source={source} />);
    const thread = () => screen.getByRole("tab", { name: "Thread" });
    await user.click(thread());
    expect(thread()).toHaveAttribute("aria-selected", "true");
    act(() => publish({ ...acmeSnapshot(), tree: { current: "", variants: [] }, asks: [] }));
    expect(screen.queryByRole("tab", { name: "Thread" })).not.toBeInTheDocument();
    act(() => publish(acmeSnapshot()));
    expect(thread()).toHaveAttribute("aria-selected", "true");
  });

  it("shows nothing before the tree has a design", () => {
    const empty = acmeSnapshot();
    const { source } = fakeSource({ ...empty, tree: { current: "", variants: [] }, asks: [] });
    const { container } = render(<Host source={source} />);
    expect(container).toBeEmptyDOMElement();
  });
});
