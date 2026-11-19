import type { Keep } from "@variance/core";
import { describe, expect, it } from "vitest";
import { changedAspects, checkKeep } from "../src/index.js";
import { editPart, factsFor, PLATFORM_NAMES, PLATFORMS, THEME } from "./helpers/paywall.js";
import { paywall, REGION } from "./helpers/paywall-screen.js";

const KEEP_ALL_BUT_LOOK: Keep = { layout: true, look: false, text: true, journey: true };

describe.each(PLATFORM_NAMES)("checkKeep on %s", (platform) => {
  const base = factsFor(platform, paywall());

  it("passes a variant that only changes what isn't kept", () => {
    const variant = factsFor(platform, paywall(), { ...THEME, brand: "#ff3b30" });
    expect(checkKeep(KEEP_ALL_BUT_LOOK, base, variant)).toEqual([]);
  });

  it("lists each kept aspect the variant changed, with its reasons", () => {
    const screen = editPart(paywall(), [REGION.actions, 0], (buy) => ({
      ...buy,
      text: "Subscribe",
      kind: "text",
    }));
    const variant = factsFor(platform, screen, { ...THEME, brand: "#ff3b30" });
    expect(changedAspects(base, variant)).toEqual(new Set(["layout", "look", "text"]));
    expect(checkKeep(KEEP_ALL_BUT_LOOK, base, variant)).toEqual([
      {
        aspect: "layout",
        reasons: [`layout: ${base.layout.children[REGION.actions]!.children[0]!.id} is now text, was button`],
      },
      { aspect: "text", reasons: ['text: "Start free trial" → "Subscribe"'] },
    ]);
  });

  it("names the token behind a look violation", () => {
    const variant = factsFor(platform, paywall(), { ...THEME, brand: "#ff3b30" });
    const keepLook: Keep = { ...KEEP_ALL_BUT_LOOK, look: true };
    expect(checkKeep(keepLook, base, variant)).toEqual([
      {
        aspect: "look",
        reasons: [`colors: ${PLATFORMS[platform].keys.brand} ${THEME.brand} → #ff3b30 (theme edited)`],
      },
    ]);
  });
});
