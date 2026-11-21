import { addChild, createTree, pick, type Tree } from "@variance/core/browser";
import type { Ask, VariantDetails } from "../../src/index.js";
import { type Design, describe, LAYOUTS, LOOKS, ORIGINAL, PLATFORMS } from "./catalog.js";

const WHOLE = { kind: "screen", screen: "paywall" } as const;
const R1_KEEP = { layout: false, look: true, text: true, journey: true };
const R2_KEEP = { layout: true, look: false, text: true, journey: true };

const SKIPPED = "sage";

const idOf = (design: Design, round: number) => `${design.id}-r${round}`;

/** Each preset variant's id with the design it shows. */
export const EXPLORED_DESIGNS: readonly (readonly [string, Design])[] = [
  ...LAYOUTS.map((design) => [idOf(design, 1), design] as const),
  ...LOOKS.map((design) => [idOf(design, 2), design] as const),
];

/** The paywall two rounds in: three layouts, "Image on top" picked, then three new looks of it. */
export function explored(): {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly asks: readonly Ask[];
} {
  let tree = createTree({
    id: ORIGINAL.id,
    branch: "main",
    platforms: [...PLATFORMS],
    status: { state: "built" },
  });
  const details: Record<string, VariantDetails> = { [ORIGINAL.id]: describe(ORIGINAL, "real", true) };
  const grow = (design: Design, round: number, from: string) => {
    const id = idOf(design, round);
    // One seeded variant the agent "couldn't get working", so the skipped note shows.
    const isSkipped = design.id === SKIPPED;
    const status = isSkipped
      ? { state: "failed" as const, reason: "The agent couldn’t get this one working after 2 tries." }
      : { state: "built" as const };
    tree = addChild(tree, from, {
      id,
      branch: `variance/paywall-${design.id}`,
      platforms: [...PLATFORMS],
      status,
    });
    details[id] = describe(design, isSkipped ? "sketch" : "real", false);
    return id;
  };
  const first = LAYOUTS.map((design) => grow(design, 1, ORIGINAL.id));
  const picked = first[0] ?? ORIGINAL.id;
  tree = pick(tree, picked);
  const second = LOOKS.map((design) => grow(design, 2, picked));
  const asks: Ask[] = [
    {
      id: "r1",
      text: "Give me a range of layouts",
      mode: "explore",
      refinement: null,
      from: ORIGINAL.id,
      selection: WHOLE,
      keep: R1_KEEP,
      variants: first,
      seconds: 52,
    },
    {
      id: "r2",
      text: "Same layout, new looks",
      mode: "explore",
      refinement: "new-looks",
      from: picked,
      selection: WHOLE,
      keep: R2_KEEP,
      variants: second,
      seconds: 41,
    },
  ];
  return { tree, details, asks };
}
