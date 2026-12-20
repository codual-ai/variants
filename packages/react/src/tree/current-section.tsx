import type { ReactNode } from "react";
import { StarterAsks } from "../asks/starter-asks.js";
import { CardGroup } from "./card-group.js";
import { TitleRow } from "./round-title.js";
import type { TreeData } from "./tree-data.js";
import type { CardSize } from "./variant-card.js";

// With the list's own bottom padding, as much room under the cards as above the title.
export const SECTION = "flex min-h-0 flex-col px-4 pt-2 pb-1 text-variants-body";
/** As wide as the panel, with padding of its own, so no card's border or focus ring is cut. */
export const SECTION_LIST = "variants-scroll -mx-4 mt-1 flex min-h-0 flex-col gap-2 px-4 pt-1 pb-1";

/** The same for one row of cards, which scrolls sideways. */
export const SECTION_ROW = "variants-scroll-x variants-faint-bar -mx-4 mt-2 shrink-0 px-4 pt-1 pb-1";

const LABEL = "Your current screen";

interface CurrentSectionProps {
  readonly data: TreeData;
  readonly size: CardSize;
  /** Put at the heading's end, such as the expand button. */
  readonly end?: ReactNode;
}

/**
 * Your current screen: its card beside the asks to start from; just the asks where a host's live phone shows the
 * screen itself.
 */
export function CurrentSection({ data, size, end }: CurrentSectionProps) {
  if (!data.showsCurrentScreen)
    return (
      <section aria-label={LABEL} className={SECTION}>
        {end !== undefined && <div className="flex justify-end empty:hidden">{end}</div>}
        <div className={SECTION_LIST}>
          <StarterAsks {...data.starters} />
        </div>
      </section>
    );
  return (
    <section aria-label={LABEL} className={SECTION}>
      <TitleRow end={end}>
        <h3 className="min-w-0 truncate font-semibold">{LABEL}</h3>
      </TitleRow>
      <div className={SECTION_LIST}>
        <div className="flex flex-wrap items-start gap-4">
          <div className="w-36 shrink-0">
            <CardGroup data={data} label="Round variants" group={LABEL} cards={[data.root]} size={size} />
          </div>
          <div className="min-w-52 flex-1">
            <StarterAsks {...data.starters} />
          </div>
        </div>
      </div>
    </section>
  );
}
