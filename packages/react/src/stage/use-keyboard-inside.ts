/** Remembers whether the keyboard is inside a part of the page, for when what it was on is replaced. */

import { type RefObject, useEffect, useRef } from "react";

/**
 * Whether the keyboard is on something inside `place`, as last heard. When what it was on is taken off the page it
 * goes nowhere else, so that still counts as being there.
 */
export function useKeyboardInside(place: RefObject<HTMLElement | null>): RefObject<boolean> {
  const isInside = useRef(false);
  useEffect(() => {
    const node = place.current;
    if (node === null) return;
    const arrive = () => {
      isInside.current = true;
    };
    const leave = (event: FocusEvent) => {
      if (event.relatedTarget !== null) isInside.current = false;
    };
    node.addEventListener("focusin", arrive);
    node.addEventListener("focusout", leave);
    return () => {
      node.removeEventListener("focusin", arrive);
      node.removeEventListener("focusout", leave);
    };
  }, [place]);
  return isInside;
}
