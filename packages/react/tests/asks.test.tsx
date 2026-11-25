import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VarianceSnapshot } from "../src/types.js";
import { acmeSnapshot, fakeSource, variant } from "./helpers/acme.js";
import { card, renderWorkspace } from "./helpers/render.js";

const askBox = () => screen.getByRole("textbox", { name: "Your ask" });
const DRAFTING = { state: "drafting" } as const;

/** The acme ask for 3 with one failed variant: still going with its replacement drafting, or ended short. */
function askForThree(stage: "replacing" | "exhausted" | "interrupted") {
  const replaced = stage === "replacing";
  const base = acmeSnapshot();
  const replacement = variant("again", "original", DRAFTING);
  const tree = { ...base.tree, variants: [...base.tree.variants, ...(replaced ? [replacement] : [])] };
  const ids = [...base.asks[0]!.variants, ...(replaced ? ["again"] : [])];
  const ended = replaced ? {} : { ended: stage };
  const ask = { ...base.asks[0]!, variants: ids, count: 3, seconds: replaced ? null : 41, ...ended };
  return { ...base, tree, asks: [ask] };
}

describe("VarianceWorkspace asks", () => {
  afterEach(() => vi.restoreAllMocks());

  it("picks the variant a typed ask grows from, so the Started from divider stays true", async () => {
    const { source, publish, user } = renderWorkspace();
    await user.click(card("Dark premium"));
    await user.type(askBox(), "Bolder{Enter}");
    expect(source.pick).toHaveBeenCalledWith("dark");
    expect(source.ask).toHaveBeenCalledWith(expect.objectContaining({ text: "Bolder", from: "dark" }));

    const before = acmeSnapshot();
    const next = { ...before.asks[0]!, id: "r2", text: "Bolder", from: "dark", variants: [] };
    act(() =>
      publish({ ...before, tree: { ...before.tree, current: "dark" }, asks: [...before.asks, next] }),
    );
    expect(screen.getByText("Started from").parentElement).toHaveTextContent("Started from Dark premium");
  });

  it("can't ask about the whole screen while every aspect is fixed", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    await user.click(screen.getByRole("switch", { name: /^Colors & type/ }));
    await user.keyboard("{Escape}");
    await user.type(askBox(), "Anything");
    expect(screen.getByRole("button", { name: /Everything is fixed/ })).toHaveTextContent(
      "Everything is fixed. Turn something off in Fixed to get variants.",
    );
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });

  it("explains that a flow with no screens drawn has nothing to ask about yet", async () => {
    const base = acmeSnapshot();
    const flow: VarianceSnapshot = {
      ...base,
      screen: "onboarding",
      tree: { current: "original", variants: [variant("original", null)] },
      details: {
        original: { name: "Current", summary: "main", isFixing: false, screens: {}, seconds: null },
      },
      asks: [],
    };
    const { user } = renderWorkspace(fakeSource(flow));
    await user.type(askBox(), "Shorter");
    expect(screen.getByText("This flow has no screens to preview yet.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });

  it("shows a variant being fixed after a rejection, and a line with no summary has no colon", () => {
    const { publish } = renderWorkspace();
    const base = acmeSnapshot();
    const tree = {
      ...base.tree,
      variants: base.tree.variants.map((each) =>
        each.id === "minimal" ? variant("minimal", "original", { state: "drafting" }) : each,
      ),
    };
    const details = {
      ...base.details,
      dark: { ...base.details.dark!, summary: "" },
      minimal: { ...base.details.minimal!, isFixing: true },
    };
    act(() => publish({ ...base, tree, details, asks: [{ ...base.asks[0]!, seconds: null }] }));
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    expect(entry).toHaveTextContent("1 ready · 1 drafting");
    expect(entry).toHaveTextContent("Drafting variant 2…");
    expect(document.body).not.toHaveTextContent(/Fixing/);
    expect(within(entry).getByRole("button", { name: "Dark premium" })).toHaveTextContent(/^•Dark premium$/);
  });

  it("counts toward the 3 asked for while a replacement drafts, and never mentions the failed one", () => {
    const { publish } = renderWorkspace();
    act(() => publish(askForThree("replacing")));
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    expect(entry).toHaveTextContent("2 ready · 1 drafting");
    expect(entry).toHaveTextContent("Drafting variant 3…");
    expect(document.body).not.toHaveTextContent(/skip|Only/i);
  });

  it("ends an ask that came back short with what fits, and no failure text", () => {
    const { publish } = renderWorkspace();
    act(() => publish(askForThree("exhausted")));
    expect(screen.getByRole("region", { name: "Same layout, new looks" })).toHaveTextContent(
      "These are the design directions that fit what you’ve fixed. Free something in Fixed to explore more.",
    );
    expect(document.body).not.toHaveTextContent(/skip|tries|fail|worked out|Make \d more/i);
    expect(screen.queryByRole("button", { name: /more/i })).not.toBeInTheDocument();
  });

  it("says plainly that an interrupted ask stopped early", () => {
    const { publish } = renderWorkspace();
    act(() => publish(askForThree("interrupted")));
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    expect(entry).toHaveTextContent("Stopped early. Ask again to continue.");
    expect(document.body).not.toHaveTextContent(/These are the design directions|skip|fail|interrupt/i);
  });

  it("says Making 1 variant for an Explore of one", () => {
    const { publish } = renderWorkspace();
    const base = acmeSnapshot();
    const ask = { ...base.asks[0]!, variants: ["dark"], seconds: null };
    const tree = {
      ...base.tree,
      variants: [variant("original", null), variant("dark", "original", DRAFTING)],
    };
    act(() => publish({ ...base, tree, asks: [ask] }));
    expect(screen.getByRole("region", { name: "Same layout, new looks" })).toHaveTextContent(
      "Making 1 variant…",
    );
  });

  it("lets an accepted variant be previewed from its line, before its build is done", async () => {
    const base = acmeSnapshot();
    const tree = {
      ...base.tree,
      variants: base.tree.variants.map((each) =>
        each.id === "minimal" ? variant("minimal", "original", { state: "accepted" }) : each,
      ),
    };
    const { user } = renderWorkspace(fakeSource({ ...base, tree }));
    const entry = screen.getByRole("region", { name: "Same layout, new looks" });
    await user.click(within(entry).getByRole("button", { name: /^Warm minimal/ }));
    expect(card("Warm minimal")).toHaveAttribute("aria-pressed", "true");
  });

  it("copies the branch, and says when it can't", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
    const { user } = renderWorkspace();
    // After user-event's setup, which puts in a clipboard of its own.
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await user.click(card("Dark premium"));
    await user.click(screen.getByRole("button", { name: "More" }));
    const item = screen.getByRole("menuitem", { name: /variance\/dark/ });
    await user.click(item);
    expect(writeText).toHaveBeenCalledWith("variance/dark");
    expect(await within(item).findByText("Copied")).toBeVisible();
    await user.click(item);
    expect(await within(item).findByText("Can’t copy")).toBeVisible();
  });
});
