import { Star } from "lucide-react";
import { FOCUS_RING } from "./button.js";
import { cn } from "./cn.js";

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
  return (
    <button
      type="button"
      aria-label={`Star ${name}`}
      aria-pressed={isStarred}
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
