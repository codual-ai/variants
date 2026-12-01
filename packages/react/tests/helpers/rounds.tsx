import { screen, within } from "@testing-library/react";
import type { Ask, VariantsSnapshot } from "../../src/types.js";
import { acmeSnapshot, variant } from "./acme.js";

/** A round "a" from `from`, which makes one variant, "a1". */
export const roundFrom = (id: string, from: string, patch: Partial<Ask> = {}): Ask => ({
  ...acmeSnapshot().asks[0]!,
  id,
  from,
  text: `Ask ${id}`,
  quickAsk: null,
  count: 1,
  variants: [`${id}1`],
  ...patch,
});

/** A workspace of these rounds, every variant drawn and named "Look a1", with `current` on the phone. */
export function workspaceOf(asks: readonly Ask[], current = "original"): VariantsSnapshot {
  const base = acmeSnapshot();
  const made = asks.flatMap((ask) => ask.variants.map((id) => variant(id, ask.from)));
  return {
    ...base,
    asks,
    tree: { current, variants: [base.tree.variants[0]!, ...made] },
    details: {
      ...base.details,
      ...Object.fromEntries(made.map(({ id }) => [id, { ...base.details.dark!, name: `Look ${id}` }])),
    },
  };
}

/** Two branches asked in turns: "b" grows a chain f, g, j and a sibling i, with other rounds between them. */
export const INTERLEAVED: readonly Ask[] = [
  roundFrom("a", "original"),
  roundFrom("b", "a1"),
  roundFrom("c", "original"),
  roundFrom("d", "c1"),
  roundFrom("e", "a1"),
  roundFrom("f", "b1"),
  roundFrom("g", "f1"),
  roundFrom("h", "c1"),
  roundFrom("i", "b1"),
  roundFrom("j", "g1"),
];
export const NUMBERS = {
  a: "1",
  b: "1.1",
  c: "2",
  d: "2.1",
  e: "1.2",
  f: "1.1.1",
  g: "1.1.2",
  h: "2.2",
  i: "1.1.3",
  j: "1.1.4",
};

export const tree = () => screen.getByRole("tree", { name: "Rounds" });
export const items = () => within(tree()).getAllByRole("treeitem");
export const row = (number: string) =>
  within(tree()).getByRole("treeitem", { name: (name) => name.startsWith(`Round ${number} · `) });
/** The numbers in the tree, top to bottom, after your current screen. */
export const numbersShown = () =>
  items()
    .slice(1)
    .map((item) => /^Round (\S+)/.exec(item.getAttribute("aria-label") ?? "")?.[1] ?? item.textContent);
/** A version's card, by its name, or "Original", among the versions of the variant on the phone. */
export const versionCard = (name: string) =>
  within(screen.getByRole("list", { name: /^Versions of / })).getByRole("button", {
    name: new RegExp(`, ${name}, \\d`),
  });
export const contentOf = (number: string) => row(number).querySelector("[data-row-content]");
