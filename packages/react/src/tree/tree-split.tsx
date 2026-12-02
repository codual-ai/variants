import type { ReactNode } from "react";

interface TreeSplitProps {
  readonly tree: ReactNode;
  readonly section: ReactNode;
  /** Whether the section has the whole column, hiding the tree. */
  readonly isExpanded: boolean;
}

/**
 * The tree above the round section, which is always as tall as its title and one row of cards, so the line between
 * them never moves; more cards scroll inside it, and the tree takes the rest. In a window too short for a few rows and
 * a whole card, they scroll together.
 */
export function TreeSplit({ tree, section, isExpanded }: TreeSplitProps) {
  return (
    <div className="variants-scroll flex min-h-0 flex-1 flex-col border-b border-border">
      {/* Hidden, not unmounted, so it comes back as it was. */}
      <div hidden={isExpanded} className="min-h-32 flex-1 border-b border-border">
        {tree}
      </div>
      <div className={isExpanded ? "flex min-h-50 flex-1 flex-col" : "flex h-[11.625rem] shrink-0 flex-col"}>
        {section}
      </div>
    </div>
  );
}
