import { describe, expect, it } from "vitest";
import { compare } from "../src/index.js";
import { editPart, factsFor, type Part, PLATFORM_NAMES } from "./helpers/paywall.js";
import { paywall, plan, REGION } from "./helpers/paywall-screen.js";

describe.each(PLATFORM_NAMES)("layout on %s", (platform) => {
  const base = factsFor(platform, paywall());
  const layoutOf = (screen: Part) => compare(base, factsFor(platform, screen)).layout;
  const regionId = (region: number) => base.layout.children[region]!.id;

  it("is unchanged when only text and styling change", () => {
    const screen = editPart(paywall(), [REGION.header, 1], (title) => ({
      ...title,
      text: "Go Pro",
      uses: [{ group: "colors", raw: "#000000" }],
    }));
    expect(layoutOf(screen)).toEqual({ changed: false });
  });

  it("reports a container whose kind changed", () => {
    const screen = editPart(paywall(), [REGION.plans], (plans): Part => ({ ...plans, kind: "stack-h" }));
    expect(layoutOf(screen)).toEqual({
      changed: true,
      reasons: [`layout: ${regionId(REGION.plans)} is now stack-h, was stack-v`],
    });
  });

  it("reports an added child at its parent", () => {
    const screen = editPart(paywall(), [REGION.plans], (plans) => ({
      ...plans,
      children: [...(plans.children ?? []), plan("Lifetime", "$149")],
    }));
    expect(layoutOf(screen)).toEqual({
      changed: true,
      reasons: [`layout: ${regionId(REGION.plans)} has 3 children, had 2`],
    });
  });

  it("reports a placed view swapped for another", () => {
    const card = (ref: string): Part => ({ kind: "view-ref", ref });
    const before = editPart(paywall(), [REGION.header, 0], () => card("PlanCard"));
    const after = editPart(paywall(), [REGION.header, 0], () => card("HeroBanner"));
    const headerImage = factsFor(platform, before).layout.children[REGION.header]!.children[0]!.id;
    expect(compare(factsFor(platform, before), factsFor(platform, after)).layout).toEqual({
      changed: true,
      reasons: [`layout: ${headerImage} now shows HeroBanner, was PlanCard`],
    });
  });

  it("counts reordered siblings as a change", () => {
    const screen = editPart(paywall(), [], (root) => {
      const [header, plans, ...rest] = root.children ?? [];
      return { ...root, children: [plans!, header!, ...rest] };
    });
    expect(layoutOf(screen)).toEqual({
      changed: true,
      reasons: [`layout: ${base.layout.id}'s children are in a new order`],
    });
  });

  it("reports each change at the highest node where it shows", () => {
    const screen = editPart(
      editPart(paywall(), [REGION.footer], (footer): Part => ({ ...footer, kind: "stack-v" })),
      [REGION.plans, 0, 1],
      (price): Part => ({ ...price, kind: "button" }),
    );
    const plansFirst = base.layout.children[REGION.plans]!.children[0]!.children[1]!.id;
    expect(layoutOf(screen)).toEqual({
      changed: true,
      reasons: [
        `layout: ${plansFirst} is now button, was text`,
        `layout: ${regionId(REGION.footer)} is now stack-v, was stack-h`,
      ],
    });
  });
});
