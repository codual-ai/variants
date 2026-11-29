import { describe, expect, it } from "vitest";
import type { RenderResult, VariantInput } from "../src/job.js";
import { renderEach, type VariantHost } from "../src/render-loop.js";
import { rgbaPng } from "./helpers/png.js";

const variants: VariantInput[] = ["compact", "midnight", "wording"].map((id) => ({ id, files: {} }));
const PNG = rgbaPng(2, 2, () => [255, 255, 255, 255]);

async function collect(results: AsyncIterable<RenderResult>) {
  const all: RenderResult[] = [];
  for await (const result of results) all.push(result);
  return all;
}

describe("renderEach", () => {
  it("streams one result per variant, in order, each with its PNG and duration", async () => {
    const shown: string[] = [];
    const host: VariantHost = {
      show: async (variant) => {
        shown.push(variant.id);
        return [];
      },
      capture: async () => PNG,
    };
    const results = await collect(renderEach(variants, host));
    expect(shown).toEqual(["compact", "midnight", "wording"]);
    expect(results.map((result) => result.variantId)).toEqual(shown);
    for (const result of results) {
      expect(result).toMatchObject({ png: PNG });
      expect("durationMs" in result && result.durationMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("captures only after the host reports the render, until two frames match, and times up to the capture", async () => {
    const events: string[] = [];
    const host: VariantHost = {
      show: async () => {
        events.push("written");
        await new Promise((resolve) => setTimeout(resolve, 30));
        events.push("rendered");
        return [];
      },
      capture: async () => {
        events.push("captured");
        return PNG;
      },
    };
    const [result] = await collect(renderEach(variants.slice(0, 1), host));
    expect(events).toEqual(["written", "rendered", "captured", "captured"]);
    expect(result && "durationMs" in result && result.durationMs).toBeGreaterThanOrEqual(25);
  });

  it("yields a failed variant's error and still renders the rest", async () => {
    const host: VariantHost = {
      show: async (variant) => {
        if (variant.id === "midnight") throw new Error("Plans failed to load");
        return [];
      },
      capture: async () => PNG,
    };
    const results = await collect(renderEach(variants, host));
    expect(results[1]).toEqual({ variantId: "midnight", error: "Plans failed to load" });
    expect(results.filter((result) => "png" in result)).toHaveLength(2);
  });

  it("reports a failed screenshot as that variant's error", async () => {
    const host: VariantHost = {
      show: async () => [],
      capture: async () => {
        throw new Error("The simulator is not booted");
      },
    };
    const [result] = await collect(renderEach(variants.slice(0, 1), host));
    expect(result).toEqual({ variantId: "compact", error: "The simulator is not booted" });
  });

  it("gives every render its own id, even for the same variant twice", async () => {
    const ids: string[] = [];
    const host: VariantHost = {
      show: async (_variant, renderId) => {
        ids.push(renderId);
        return [];
      },
      capture: async () => PNG,
    };
    await collect(renderEach(variants.slice(0, 1), host));
    await collect(renderEach(variants.slice(0, 1), host));
    expect(ids[0]).toMatch(/^compact-/);
    expect(new Set(ids).size).toBe(2);
  });

  it("places the elements the host reports on the screenshot, as fractions of its size", async () => {
    const button = { frame: { x: 0, y: 1, width: 2, height: 1 }, label: "Buy", role: "button" as const };
    const host: VariantHost = { show: async () => [button], capture: async () => PNG };
    const [result] = await collect(renderEach(variants.slice(0, 1), host));
    expect(result).toMatchObject({
      elements: [{ rect: { x: 0, y: 0.5, width: 1, height: 0.5 }, label: "Buy", role: "button" }],
    });
  });
});
