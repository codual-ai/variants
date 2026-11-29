import { IMAGE_RULE } from "@codual/variants-core/browser";
import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NEEDS_ROOM } from "../src/top-bar/fixed-control.js";
import type { VariantsSnapshot } from "../src/types.js";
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

describe("VariantsWorkspace asks", () => {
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

  it("won't fix the last free one of Layout, Colors & type and Text, and says why", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: /^Fixed:/ }));
    const look = screen.getByRole("switch", { name: /^Colors & type/ });
    expect(look).toBeDisabled();
    expect(look).toHaveAccessibleName("Colors & type");
    expect(look).toHaveAccessibleDescription(NEEDS_ROOM);
    await user.click(look);
    expect(source.fix).not.toHaveBeenCalled();
  });

  it("explains that a flow with no screens drawn has nothing to ask about yet", async () => {
    const base = acmeSnapshot();
    const flow: VariantsSnapshot = {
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
    const item = screen.getByRole("menuitem", { name: /variants\/dark/ });
    await user.click(item);
    expect(writeText).toHaveBeenCalledWith("variants/dark");
    expect(await within(item).findByText("Copied")).toBeVisible();
    await user.click(item);
    expect(await within(item).findByText("Can’t copy")).toBeVisible();
  });
});

describe("references in the ask box", () => {
  afterEach(() => vi.restoreAllMocks());
  const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4];
  const png = (name: string) => new File([new Uint8Array(PNG_START)], name, { type: "image/png" });
  const addLink = async (user: ReturnType<typeof renderWorkspace>["user"], url: string) => {
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.type(screen.getByRole("textbox", { name: "Link" }), `${url}{Enter}`);
  };

  it("adds images and links up to 4, removes one, and sends the rest with the ask", async () => {
    const { source, user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.upload(screen.getByLabelText("Choose an image"), [png("a.png"), png("b.png")]);
    await screen.findByRole("img", { name: "Reference 2" });
    await addLink(user, "https://example.com/pricing");
    await user.click(screen.getByRole("button", { name: "Remove reference 1" }));
    await addLink(user, "https://example.com/a");
    await addLink(user, "https://example.com/b");
    const references = screen.getByRole("list", { name: "References" });
    expect(within(references).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Add image" })).toBeDisabled();

    await user.type(askBox(), "Like these{Enter}");
    const sent = vi.mocked(source.ask).mock.calls[0]?.[0];
    expect(sent?.references?.map((reference) => reference.kind)).toEqual(["image", "link", "link", "link"]);
    expect(screen.queryByRole("list", { name: "References" })).not.toBeInTheDocument();
  });

  it("leaves out a file that isn't really an image, or one past 4, and says what it takes", async () => {
    const { user } = renderWorkspace();
    await user.click(screen.getByRole("button", { name: "Add image" }));
    const fake = new File(["#!/bin/sh"], "x.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Choose an image"), [fake, png("real.png")]);
    await screen.findByRole("img", { name: "Reference 1" });
    expect(screen.getByRole("alert")).toHaveTextContent(IMAGE_RULE);
    const read = vi.spyOn(FileReader.prototype, "readAsDataURL");
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.upload(screen.getByLabelText("Choose an image"), ["b", "c", "d", "e"].map(png));
    await screen.findByRole("img", { name: "Reference 4" });
    expect(read).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("alert")).toHaveTextContent(IMAGE_RULE);
  });

  it("waits for images still being read before it can send", async () => {
    const { source, user } = renderWorkspace();
    let release = () => {};
    const reading = new Promise<void>((resolve) => {
      release = resolve;
    });
    const readNow = FileReader.prototype.readAsDataURL;
    vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader, file) {
      void reading.then(() => readNow.call(this, file));
    });
    await user.type(askBox(), "Like this");
    await user.click(screen.getByRole("button", { name: "Add image" }));
    await user.upload(screen.getByLabelText("Choose an image"), png("a.png"));
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    release();
    await screen.findByRole("img", { name: "Reference 1" });
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(source.ask).toHaveBeenCalledWith(
      expect.objectContaining({ references: [expect.objectContaining({ kind: "image" })] }),
    );
  });
});
