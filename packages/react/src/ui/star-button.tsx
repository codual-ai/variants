import { Star } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { FOCUS_RING } from "./button.js";
import { cn } from "./cn.js";

/** Marks the Starred button, which takes the keyboard from a star that goes when no other star in its list can. */
export const STARRED_BUTTON = { "data-starred-button": "" };

export interface StarProps {
  readonly name: string;
  readonly isStarred: boolean;
  readonly onToggle: () => void;
}

/** ☆, or ★ on a starred design; it never changes what's on the phone. */
export function StarButton({
  name,
  isStarred,
  onToggle,
  className,
}: StarProps & { readonly className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current;
    return () => {
      // With Starred on, a card that loses its star goes, and this with it: the keyboard stays in its list, or its panel.
      if (own === null || own !== document.activeElement) return;
      const neighbor = [...(own.closest("ul")?.querySelectorAll<HTMLElement>("[data-star]") ?? [])].find(
        (star) => star !== own,
      );
      (neighbor ?? own.closest("aside")?.querySelector<HTMLElement>("[data-starred-button]"))?.focus();
    };
  }, []);
  return (
    <button
      ref={button}
      type="button"
      aria-label={`Star ${name}`}
      aria-pressed={isStarred}
      data-star
      onClick={onToggle}
      className={cn(
        "grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-foreground",
        isStarred && "text-foreground",
        FOCUS_RING,
        className,
      )}
    >
      <Star aria-hidden className={cn("size-4", isStarred && "fill-current")} />
    </button>
  );
}
