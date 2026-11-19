import { describe, expect, it } from "vitest";
import { compare } from "../src/index.js";
import { editPart, factsFor, type Part, PLATFORM_NAMES } from "./helpers/paywall.js";
import { paywall, REGION } from "./helpers/paywall-screen.js";

const START_TRIAL = [REGION.actions, 0];

const withButton = (path: readonly number[], change: Partial<Part>) =>
  editPart(paywall(), path, (part) => ({ ...part, ...change }));

describe.each(PLATFORM_NAMES)("text on %s", (platform) => {
  const base = factsFor(platform, paywall());
  const textOf = (screen: Part) => compare(base, factsFor(platform, screen)).text;

  it("reads a rewritten string as a swap", () => {
    expect(textOf(withButton(START_TRIAL, { text: "Try it free" }))).toEqual({
      changed: true,
      reasons: ['text: "Start free trial" → "Try it free"'],
    });
  });

  it("ignores where a string moved to when the layout changed", () => {
    const screen = editPart(paywall(), [], (root) => ({
      ...root,
      children: [...(root.children ?? [])].reverse(),
    }));
    expect(textOf(screen)).toEqual({ changed: false });
  });

  it("reads strings swapped between places when the layout is the same", () => {
    const screen = editPart(paywall(), [REGION.plans], (plans) => ({
      ...plans,
      children: [...(plans.children ?? [])].reverse(),
    }));
    expect(compare(base, factsFor(platform, screen))).toMatchObject({
      layout: { changed: false },
      text: { changed: true, reasons: ["text: strings in new places"] },
    });
  });

  it("counts a repeated string each time", () => {
    const screen = editPart(paywall(), [REGION.features], (list) => ({
      ...list,
      children: [...(list.children ?? []), { kind: "text", text: "Offline mode" }],
    }));
    expect(textOf(screen)).toEqual({ changed: true, reasons: ['text: added "Offline mode"'] });
  });

  it("reads a removed string", () => {
    const screen = editPart(paywall(), [REGION.header], (header) => ({
      ...header,
      children: (header.children ?? []).slice(0, 2),
    }));
    expect(textOf(screen)).toEqual({
      changed: true,
      reasons: ['text: removed "Everything you need to ship faster"'],
    });
  });
});

describe.each(PLATFORM_NAMES)("journey on %s", (platform) => {
  const base = factsFor(platform, paywall());
  const journeyOf = (screen: Part) => compare(base, factsFor(platform, screen)).journey;

  it("reads an action that leads somewhere new", () => {
    expect(journeyOf(withButton(START_TRIAL, { action: "plans" }))).toEqual({
      changed: true,
      reasons: ["journey: an action to checkout → an action to plans"],
    });
  });

  it("ignores a second action to the same place and a new label", () => {
    const screen = editPart(withButton(START_TRIAL, { text: "Subscribe" }), [REGION.header], (header) => ({
      ...header,
      children: [...(header.children ?? []), { kind: "button", text: "Upgrade", action: "checkout" }],
    }));
    expect(journeyOf(screen)).toEqual({ changed: false });
  });

  it("reads the flow's screens", () => {
    const variant = factsFor(platform, paywall());
    variant.journey.screens.push("welcome");
    expect(compare(base, variant).journey).toEqual({
      changed: true,
      reasons: ["journey: added screen welcome"],
    });
    expect(compare(variant, base).journey).toEqual({
      changed: true,
      reasons: ["journey: removed screen welcome"],
    });
  });
});
