import type { ReactNode } from "react";
import { cn } from "../ui/cn.js";

interface TreeSplitProps {
  readonly tree: ReactNode;
  readonly section: ReactNode;
  /** Whether the section has the whole column, hiding the tree. */
  readonly isExpanded: boolean;
  /** Whether the section is one row of cards over a note: then it's as tall as they are, and never scrolls. */
  readonly hasNote: boolean;
}

function sectionHeight({ isExpanded, hasNote }: Pick<TreeSplitProps, "isExpanded" | "hasNote">): string {
  if (isExpanded) return "min-h-50 flex-1";
  return hasNote ? "shrink-0" : "max-h-[65%] min-h-76";
}

/**
 * The tree above the round section: the section as tall as its cards, up to most of the column, where they scroll, and
 * the tree takes the rest, so the cards have as much room under them as above. In a window too short for a few rows and
 * a whole card, they scroll together.
 */
export function TreeSplit({ tree, section, isExpanded, hasNote }: TreeSplitProps) {
  return (
    <div className="variants-scroll flex min-h-0 flex-1 flex-col border-b border-border">
      {/* Hidden, not unmounted, so it comes back as it was. */}
      <div hidden={isExpanded} className="min-h-20 flex-1 border-b border-border">
        {tree}
      </div>
      <div className={cn("flex flex-col", sectionHeight({ isExpanded, hasNote }))}>{section}</div>
    </div>
  );
}
