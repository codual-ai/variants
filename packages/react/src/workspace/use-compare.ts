import { archivedVariants, type Variant } from "@codual/variants-core/browser";
import { useCallback, useRef, useState } from "react";
import type { VariantsSnapshot } from "../types.js";
import { canPreview, isSkipped } from "../variant-state.js";

/** Compare: off; waiting for another design to be clicked; or showing one beside the one on the phone. */
type CompareState =
  | { readonly kind: "off" }
  | { readonly kind: "choosing" }
  | { readonly kind: "comparing"; readonly second: Variant };

/** Where Compare was pressed, and the design clicked since; `null` until one is. */
interface Asked {
  readonly screen: string;
  readonly first: string;
  readonly second: string | null;
}

/** The designs that can be compared: neither left out nor archived. */
function choicesIn({ tree, asks, archived }: VariantsSnapshot): readonly Variant[] {
  const hidden = archivedVariants(asks, archived);
  return tree.variants.filter((each) => each.parent === null || !(isSkipped(each) || hidden.has(each.id)));
}

function stateOf(asked: Asked | null, snapshot: VariantsSnapshot, phone: string): CompareState {
  if (asked === null || asked.screen !== snapshot.screen || asked.first !== phone) return { kind: "off" };
  if (asked.second === null) return { kind: "choosing" };
  const second = choicesIn(snapshot).find(({ id }) => id === asked.second);
  return second === undefined ? { kind: "off" } : { kind: "comparing", second };
}

/**
 * Compare, which leaves the phone, and so what asks start from, as it is. It ends once the phone or the screen changes,
 * or the second design is gone or archived.
 */
export function useCompare(snapshot: VariantsSnapshot, phone: string) {
  const { screen } = snapshot;
  const [asked, setAsked] = useState<Asked | null>(null);
  // Whether someone just closed it, rather than another window or a design that went.
  const [wasLeft, setLeft] = useState(false);
  const settle = useCallback(() => setLeft(false), []);
  const button = useRef<HTMLButtonElement>(null);
  const state = stateOf(asked, snapshot, phone);
  if (asked !== null && state.kind === "off") setAsked(null);
  return {
    state,
    /** Whether clicking a design compares it, rather than putting it on the phone. */
    isOn: state.kind !== "off",
    /** Whether there's another design to compare with. */
    canStart: choicesIn(snapshot).some((each) => each.id !== phone && canPreview(each)),
    start: () => setAsked({ screen, first: phone, second: null }),
    /** Puts a design beside the one on the phone, in place of any other. */
    choose: (second: string) => {
      if (second !== phone) setAsked({ screen, first: phone, second });
    },
    /** Closes it, as someone does: Done, Escape, or Compare pressed again. */
    leave: () => {
      setAsked(null);
      setLeft(true);
    },
    wasLeft,
    /** Marks the keyboard as given back after someone closed it. */
    settle,
    /** The Compare button, which takes the keyboard back once someone closes Compare. */
    button,
  };
}
