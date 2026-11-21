import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });

describe("VarianceWorkspace focus", () => {
  it("moves focus to the ask box after choosing or clearing a part", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    expect(askBox()).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Deselect Plans" }));
    expect(askBox()).toHaveFocus();
  });

  it("moves focus to the ask box after Pick this one and Use this one", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: "Pick this one" }));
    expect(askBox()).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Use this one" }));
    expect(askBox()).toHaveFocus();
  });

  it("moves focus to the ask box after starting from a suggestion", async () => {
    const empty = acmeSnapshot();
    const { user } = renderWorkspace(
      fakeSource({ ...empty, tree: { ...empty.tree, variants: empty.tree.variants.slice(0, 1) }, asks: [] }),
    );
    await user.click(screen.getByRole("button", { name: "Try new looks" }));
    expect(askBox()).toHaveFocus();
  });

  it("sends once when the ask is sent twice in a row", async () => {
    const { source, user } = renderWorkspace();
    await user.type(askBox(), "Bolder{Enter}{Enter}");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledOnce();
  });
});

describe("VarianceWorkspace long names", () => {
  it("cuts long names short and shows them in full on hover", () => {
    const long = "A very long name that keeps going well past any sensible width";
    const base = acmeSnapshot();
    const { publish } = renderWorkspace();
    act(() =>
      publish({
        ...base,
        project: {
          ...base.project,
          name: long,
          branch: `variance/${long}`,
          screens: base.project.screens.map((each) =>
            each.id === "paywall" ? { ...each, name: long } : each,
          ),
        },
        asks: base.asks.map((ask) => ({ ...ask, text: long, refinement: null })),
      }),
    );
    expect(screen.getAllByTitle(long).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTitle(`variance/${long}`)).toBeVisible();
    expect(screen.getByTitle(`R1 “${long}”`)).toBeVisible();
  });

  it("says when no screen matches the search", async () => {
    const { user } = renderWorkspace();
    await user.click(askBox());
    await user.keyboard("{Meta>}k{/Meta}");
    await user.type(screen.getByRole("combobox", { name: "Search screens and flows" }), "zzz");
    expect(
      within(screen.getByRole("listbox", { name: "Screens and flows" })).getByText("No screens match"),
    ).toBeVisible();
  });
});
