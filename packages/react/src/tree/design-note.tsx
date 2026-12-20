import type { TreeData } from "./tree-data.js";

interface DesignNoteProps {
  readonly data: TreeData;
  /** The ids of the designs it's under. */
  readonly cards: readonly string[];
}

/**
 * What the design on the phone changed and why, in the agent's words, under the cards it's one of. Three lines tall,
 * or two in a wide panel, so the section is the same height for every round; a longer note scrolls.
 */
export function DesignNote({ data: { previewing, details }, cards }: DesignNoteProps) {
  return (
    <div className="shrink-0 pt-1 pb-2">
      {/* Its own for each design, so each note starts from its top. */}
      <div
        key={previewing}
        className="variants-faint-bar -mr-3 h-15 @min-[416px]/panel:h-10 overflow-x-hidden overflow-y-scroll pr-2"
      >
        {cards.includes(previewing) && (
          <p className="text-pretty wrap-anywhere text-variants-body text-foreground/80">
            {details[previewing]?.summary}
          </p>
        )}
      </div>
    </div>
  );
}
