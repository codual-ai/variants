import { Star } from "lucide-react";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { STARRED_BUTTON } from "../ui/star-button.js";
import type { StarredView } from "./use-outline-view.js";

/** "★ Starred (2)" in the header: shows only the rounds with a starred design, and their starred cards. */
export function StarredToggle({ view }: { readonly view: StarredView }) {
  return (
    <Button
      variant="outline"
      size="xs"
      aria-pressed={view.isOnly}
      onClick={() => view.setOnly(!view.isOnly)}
      className={cn(
        "rounded-full font-normal",
        view.isOnly && "border-foreground bg-foreground text-background hover:bg-foreground",
      )}
      {...STARRED_BUTTON}
    >
      <Star aria-hidden className="fill-current" />
      Starred{view.count > 0 && ` (${view.count})`}
    </Button>
  );
}

/** In place of the rounds while Starred has none to show. */
export function NoStarred({ view }: { readonly view: StarredView }) {
  return (
    <p className="px-2 py-1 text-variants-meta text-muted-foreground">
      {view.count === 0
        ? "No starred designs yet. Press ☆ on one you like."
        : "No starred design led to what's on your phone."}
    </p>
  );
}
