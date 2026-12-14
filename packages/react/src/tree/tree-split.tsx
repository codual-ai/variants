import type { ReactNode } from "react";

interface TreeSplitProps {
  readonly tree: ReactNode;
  readonly section: ReactNode;
  /** Whether the section has the whole column, hiding the tree. */
  readonly isExpanded: boolean;
}

/**
 * The tree above the round section: the tree only as tall as its rows, up to under half the column, where it scrolls,
 * and the section, with its cards, takes the rest. In a window too short for a few rows and a whole card, they scroll
 * together.
 */
export function TreeSplit({ tree, section, isExpanded }: TreeSplitProps) {
  return (
    <div className="variants-scroll flex min-h-0 flex-1 flex-col border-b border-border">
      {/* Hidden, not unmounted, so it comes back as it was. */}
      <div hidden={isExpanded} className="flex max-h-[45%] min-h-20 shrink-0 flex-col border-b border-border">
        {tree}
      </div>
      <div
        className={isExpanded ? "flex min-h-50 flex-1 flex-col" : "flex min-h-[11.625rem] flex-1 flex-col"}
      >
        {section}
      </div>
    </div>
  );
}
