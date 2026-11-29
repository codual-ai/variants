import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, variant } from "./helpers/acme.js";
import { card, continueFrom, renderWorkspace } from "./helpers/render.js";

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });

/** Acme with its ask still running: one variant ready, one drafting. */
function running(): VariantsSnapshot {
  const base = acmeSnapshot();
  const tree = {
    ...base.tree,
    variants: base.tree.variants.map((each) =>
      each.id === "minimal" ? variant("minimal", "original", { state: "drafting" }) : each,
    ),
  };
  return { ...base, tree, asks: [{ ...base.asks[0]!, seconds: null, startedAt: Date.now() }] };
}

describe("quick asks fill the box", () => {
  it("drops the chip's ask on switching to Refine, so Refine is what is sent", async () => {
    const { source, user } = renderWorkspace();
    await continueFrom(user, "Dark premium");
    await user.click(screen.getByRole("button", { name: "Design directions" }));
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(screen.queryByRole("button", { name: "Remove Design directions" })).not.toBeInTheDocument();
    await user.type(askBox(), "Bigger price{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Bigger price", mode: "refine", quickAsk: null }),
    );
  });

  it("are offered only for a variant, and fill the box, which Escape empties again", async () => {
    const { source, user } = renderWorkspace();
    expect(screen.queryByRole("button", { name: "Design directions" })).not.toBeInTheDocument();
    await continueFrom(user, "Dark premium");
    await user.type(askBox(), "x");
    expect(screen.queryByRole("button", { name: "Design directions" })).not.toBeInTheDocument();
    await user.clear(askBox());
    await user.click(screen.getByRole("button", { name: "Design directions" }));
    expect(askBox()).toHaveValue("");
    expect(askBox()).toHaveAttribute("placeholder", "Add a note (optional)…");
    expect(screen.getByRole("button", { name: "Remove Design directions" })).toBeVisible();
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent(
      "New design directions from Dark premium. Starts when you send.",
    );
    await user.keyboard("{Escape}");
    expect(askBox()).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Remove Design directions" })).not.toBeInTheDocument();
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("send once, however fast the button is pressed again", async () => {
    const { source, user } = renderWorkspace();
    await user.type(askBox(), "Bolder");
    await user.dblClick(screen.getByRole("button", { name: "Ask" }));
    await user.type(askBox(), "Again{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(1);
  });
});

describe("one ask at a time", () => {
  it("stops the running ask once, from the send button or the strip above the box, whatever is typed", async () => {
    const { source, publish, user } = renderWorkspace();
    act(() => publish(running()));
    await user.click(card("Dark premium"));
    expect(screen.queryByRole("button", { name: "Design directions" })).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Ask for variants" })).toHaveTextContent(
      "Wait for this ask to finish, or stop it.",
    );
    const strip = screen.getByRole("region", { name: "Running ask" });
    expect(strip).toHaveTextContent("Round 1Making 2 variants · 1 of 2 ready");
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.ask).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Stop this ask" }));
    expect(source.stop).toHaveBeenCalledWith("r1");
    expect(within(strip).getByRole("button", { name: "Stopping…" })).toHaveAttribute("aria-disabled", "true");
    await user.click(within(strip).getByRole("button", { name: "Stopping…" }));
    const form = screen.getByRole("form", { name: "Ask for variants" });
    await user.click(within(form).getByRole("button", { name: "Stopping…" }));
    expect(askBox()).toHaveValue("Bolder");
    expect(source.stop).toHaveBeenCalledTimes(1);
  });

  it("says a stopped ask kept its ready variants, and announces it", async () => {
    const { publish, user } = renderWorkspace();
    act(() => publish(running()));
    const stopped = running();
    const ask = { ...stopped.asks[0]!, seconds: 30, ended: "stopped" as const, variants: ["dark"] };
    act(() => publish({ ...stopped, asks: [ask] }));
    expect(screen.getByText("Ask stopped. 1 variant kept")).toHaveAttribute("aria-live", "polite");
    await user.click(card("Dark premium"));
    expect(screen.getByRole("complementary", { name: "Details" })).toHaveTextContent(
      "You stopped this ask. Ready variants are kept.",
    );
  });

  it("shows the refusal of a second ask in the ask box", () => {
    const { publish } = renderWorkspace();
    const refusal = "An ask is already running on this screen. Stop it or wait for it to finish.";
    act(() => publish({ ...running(), error: refusal }));
    expect(
      within(screen.getByRole("form", { name: "Ask for variants" })).getByRole("alert"),
    ).toHaveTextContent(refusal);
  });

  it("counts the asks running on the screen in the Variants header, and in the strip above the box", async () => {
    const { publish, user } = renderWorkspace();
    act(() => publish(running()));
    const tree = screen.getByRole("complementary", { name: "Variants" });
    expect(within(tree).getByRole("heading", { name: /Variants/ })).toHaveTextContent("1 running");
    await user.click(card("Dark premium"));
    expect(screen.getByRole("region", { name: "Running ask" })).toHaveTextContent("Round 1");
    expect(card("Dark premium")).toHaveAttribute("aria-pressed", "true");
  });
});
