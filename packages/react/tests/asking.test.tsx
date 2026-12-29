import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { VariantsSnapshot } from "../src/types.js";
import { acmeSnapshot, variant } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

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

describe("the ask box", () => {
  it("drops a starter ask on switching to Refine, and puts back what was typed before it", async () => {
    const { source, user } = renderWorkspace();
    await user.type(askBox(), "Mine");
    await user.click(screen.getByRole("button", { name: "Try different layouts" }));
    expect(askBox()).toHaveValue("Try different layouts");
    expect(screen.getByRole("button", { name: "Remove Try different layouts" })).toBeVisible();
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    await user.type(askBox(), "{Enter}");
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Mine", mode: "refine", quickAsk: null }),
    );
  });

  it("empties of a starter ask on Escape", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Try different layouts" }));
    await user.keyboard("{Escape}");
    expect(askBox()).toHaveValue("");
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("sends once, however fast the button is pressed again", async () => {
    const { source, user } = renderWorkspace();
    await user.type(askBox(), "Bolder");
    await user.dblClick(screen.getByRole("button", { name: "Ask" }));
    await user.type(askBox(), "Again{Enter}");
    expect(source.ask).toHaveBeenCalledTimes(1);
  });

  it("locks the box quietly while the ask is taken, its send button busy, then frees it", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.type(askBox(), "Bolder{Enter}");
    const send = screen.getByRole("button", { name: "Ask" });
    expect(send).toHaveAttribute("aria-busy", "true");
    await user.type(askBox(), "Again{Enter}");
    await user.click(send);
    expect(send).toBeDisabled();
    expect(askBox()).toHaveValue("Again");
    expect(screen.getByRole("form", { name: "Ask for variants" })).not.toHaveTextContent("One moment");
    expect(source.ask).toHaveBeenCalledTimes(1);
    const base = acmeSnapshot();
    const started = { ...base.asks[0]!, id: "r2", text: "Bolder", seconds: null, startedAt: Date.now() };
    act(() => publish({ ...base, asks: [...base.asks, started] }));
    const queue = screen.getByRole("button", { name: "Queue" });
    expect(queue).not.toHaveAttribute("aria-busy");
    expect(queue).toBeEnabled();
  });
});

describe("one ask at a time", () => {
  it("stops the running ask once, from the strip above the box, whatever is typed", async () => {
    const { source, publish, user } = renderWorkspace();
    act(() => publish(running()));
    await user.click(card("Dark premium"));
    const strip = screen.getByRole("region", { name: "Running ask" });
    expect(strip).toHaveTextContent("Round 1Making 2 variants · 1 of 2 ready");
    await user.type(askBox(), "Bolder");
    await user.click(within(strip).getByRole("button", { name: "Stop" }));
    expect(source.stop).toHaveBeenCalledWith("r1");
    expect(within(strip).getByRole("button", { name: "Stopping…" })).toHaveAttribute("aria-disabled", "true");
    expect(within(strip).getByRole("button", { name: "Stopping…" })).toHaveAttribute("aria-busy", "true");
    await user.click(within(strip).getByRole("button", { name: "Stopping…" }));
    expect(askBox()).toHaveValue("Bolder");
    expect(source.stop).toHaveBeenCalledTimes(1);
    expect(source.ask).not.toHaveBeenCalled();
  });

  it("says a stopped ask kept its ready variants, and announces it", async () => {
    const { publish, user } = renderWorkspace();
    act(() => publish(running()));
    const stopped = running();
    const ask = { ...stopped.asks[0]!, seconds: 30, ended: "stopped" as const, variants: ["dark"] };
    act(() => publish({ ...stopped, asks: [ask] }));
    expect(screen.getByText("Ask stopped. 1 variant kept")).toHaveAttribute("aria-live", "polite");
    await user.click(card("Dark premium"));
    expect(screen.getByRole("region", { name: "Round 1" })).toHaveTextContent(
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
    expect(within(tree).getByRole("tablist", { name: "View" }).parentElement).toHaveTextContent("1 running");
    await user.click(card("Dark premium"));
    expect(screen.getByRole("region", { name: "Running ask" })).toHaveTextContent("Round 1");
    expect(card("Dark premium")).toHaveAttribute("aria-pressed", "true");
  });
});
