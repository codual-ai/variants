import type { ReactNode } from "react";

interface TreeSplitProps {
  readonly tree: ReactNode;
  readonly section: ReactNode;
  /** Whether the section has the whole column, hiding the tree. */
  readonly isExpanded: boolean;
}

/**
 * The tree above the round section, each the same height whatever it holds; what doesn't fit scrolls inside it. In a
 * window too short for a few rows and a whole card, they scroll together.
 */
export function TreeSplit({ tree, section, isExpanded }: TreeSplitProps) {
  return (
    <div className="variants-scroll flex min-h-0 flex-1 flex-col border-b border-border">
      {/* Hidden, not unmounted, so it comes back as it was. */}
      <div hidden={isExpanded} className="h-3/5 min-h-32 border-b border-border">
        {tree}
      </div>
      <div className="flex min-h-50 flex-1 flex-col">{section}</div>
    </div>
  );
}
