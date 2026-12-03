import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });

describe("VariantsWorkspace focus", () => {
  it("moves focus to the ask box after choosing or clearing a part", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Selector/ }));
    await user.click(screen.getByRole("button", { name: "Select Plans" }));
    expect(askBox()).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Deselect Plans" }));
    expect(askBox()).toHaveFocus();
  });

  it("keeps focus on Save as branch while it works", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: "Save as branch" }));
    expect(screen.getByRole("button", { name: "Saving…" })).toHaveFocus();
  });

  it("keeps focus on the main button as the phone steps to the next design", async () => {
    const { user } = renderWorkspace();
    await user.click(card("Dark premium"));
    const save = within(preview()).getByRole("button", { name: "Save as branch" });
    act(() => save.focus());
    await user.keyboard("]");
    expect(within(preview()).getByRole("heading", { name: "Warm minimal" })).toBeInTheDocument();
    expect(save).toHaveFocus();
  });

  it("keeps focus on the main button when its tip goes away", async () => {
    const { publish, user } = renderWorkspace();
    await user.click(card("Warm minimal"));
    await user.click(screen.getByRole("button", { name: "Platform: iOS, Ready" }));
    await user.click(screen.getByRole("menuitemradio", { name: /Android/ }));
    const save = within(preview()).getByRole("button", { name: "Save as branch" });
    expect(save).toHaveAttribute("aria-disabled", "true");
    act(() => save.focus());
    const drawn = acmeSnapshot();
    const minimal = { ...drawn.details.minimal!, screens: drawn.details.dark!.screens };
    act(() => publish({ ...drawn, details: { ...drawn.details, minimal } }));
    expect(save).not.toHaveAttribute("aria-disabled");
    expect(save).toHaveFocus();
  });

  it("moves focus to the ask box after starting from a suggestion", async () => {
    const empty = acmeSnapshot();
    const { user } = renderWorkspace(
      fakeSource({ ...empty, tree: { ...empty.tree, variants: empty.tree.variants.slice(0, 1) }, asks: [] }),
    );
    await user.click(screen.getByRole("button", { name: "Try new colors & type" }));
    expect(askBox()).toHaveFocus();
  });
});

describe("VariantsWorkspace long names", () => {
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
          branch: `variants/${long}`,
          screens: base.project.screens.map((each) =>
            each.id === "paywall" ? { ...each, name: long } : each,
          ),
        },
        asks: base.asks.map((ask) => ({ ...ask, text: long, quickAsk: null })),
      }),
    );
    expect(screen.getAllByTitle(long).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTitle(`variants/${long}`)).toBeVisible();
    expect(screen.getByTitle(`Round 1 · “${long}” · from Current`)).toBeVisible();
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
