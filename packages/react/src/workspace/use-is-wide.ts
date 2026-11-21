import { type RefObject, useCallback, useSyncExternalStore } from "react";

/** Whether `element` is at least `minWidth` wide, kept current as it resizes; wide until it is measured. */
export function useIsWide(element: RefObject<HTMLElement | null>, minWidth: number): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const target = element.current;
      if (target === null) return () => {};
      const observer = new ResizeObserver(onChange);
      observer.observe(target);
      return () => observer.disconnect();
    },
    [element],
  );
  const isWide = () => (element.current?.clientWidth ?? minWidth) >= minWidth;
  return useSyncExternalStore(subscribe, isWide, () => true);
}
