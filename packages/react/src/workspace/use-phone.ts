import { archivedVariants, nearestKept } from "@codual/variants-core/browser";
import { useEffect, useState } from "react";
import type { VariantsSnapshot, VariantsSource } from "../types.js";
import { isSkipped } from "../variant-state.js";

/** The variant on this window's phone, on one screen. */
interface OnPhone {
  readonly screen: string;
  readonly variant: string;
}

/**
 * What the phone shows: as this window left it, while that screen is open and that variant is still here; else as the
 * screen was last left in any window, or your current screen. An archived design gives way to the nearest kept one up
 * its path.
 */
function phoneOn({ screen, tree, asks, archived }: VariantsSnapshot, left: OnPhone | null): OnPhone {
  const isHere = (id: string) =>
    tree.variants.some((variant) => variant.id === id && (variant.parent === null || !isSkipped(variant)));
  const kept = (variant: string) => ({
    screen,
    variant: nearestKept(tree, variant, archivedVariants(asks, archived)),
  });
  if (left?.screen === screen && isHere(left.variant)) return kept(left.variant);
  return isHere(tree.current)
    ? kept(tree.current)
    : { screen, variant: tree.variants[0]?.id ?? tree.current };
}

/**
 * The variant on this window's phone, which its next ask grows from. Each window has its own, so on one screen no other
 * window, ask or chat changes it under someone typing; but a screen opened elsewhere opens here too, showing what that
 * screen was left on. The window in use says what it shows, for the chat and for a reload.
 */
export function usePhone(source: VariantsSource, snapshot: VariantsSnapshot) {
  const { screen } = snapshot;
  const [left, setLeft] = useState(() => phoneOn(snapshot, null));
  const phone = phoneOn(snapshot, left);
  const isNewScreen = phone.screen !== left.screen;
  if (isNewScreen || phone.variant !== left.variant) setLeft(phone);
  useEffect(() => {
    // Nothing to say before the tree has a variant.
    if (phone.variant === "") return;
    const say = () => source.pick(screen, phone.variant);
    window.addEventListener("focus", say);
    return () => window.removeEventListener("focus", say);
  }, [source, screen, phone.variant]);
  return {
    phone: phone.variant,
    /** Whether another screen just opened, so nothing about the one before holds. */
    isNewScreen,
    preview: (variant: string) => {
      setLeft({ screen, variant });
      source.pick(screen, variant);
    },
  };
}
