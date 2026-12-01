import type { Variant } from "@codual/variants-core/browser";
import { LoaderCircle, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { roundLabel } from "../ask-rounds.js";
import { variantCount } from "../ask-summary.js";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { hasPicture } from "../variant-state.js";
import { CardGroup, type CardSize, revealPhoneCard } from "./card-group.js";
import { askTitle, NO_VARIANTS, nameOf, roundStatus, type TreeData, variantsIn } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";

/** What the section shows: a round, or your current screen as a round of one. */
interface Shown {
  readonly heading: string;
  /** What was asked, a Refine's after what it refined; or your current screen's branch. */
  readonly about: string;
  /** "1 of 3 ready" while the round is being made, or nothing. */
  readonly status: string;
  /** "3 variants" once an Explore is done and has some, or nothing. */
  readonly count: string;
  readonly cards: readonly Variant[];
}

function shownIn(data: TreeData, selected: string): Shown {
  const ask = data.outline.rounds.get(selected);
  if (ask === undefined) {
    const { branch } = data.root;
    return { heading: "Your current screen", about: branch, status: "", count: "", cards: [data.root] };
  }
  const status = roundStatus(data, ask);
  const cards = variantsIn(data, ask.variants);
  const count = ask.mode === "explore" && status === "" && cards.length > 0 ? variantCount(cards.length) : "";
  return { heading: roundLabel(ask), about: askTitle(data, ask), status, count, cards };
}

/**
 * The selected round under the tree: what was asked, and its variants as cards, then the versions of the one on the
 * phone. Expanded, it takes the tree's place, with larger cards. Only the cards scroll.
 */
export function RoundSection({ data, view }: { readonly data: TreeData; readonly view: OutlineView }) {
  const { heading, about, status, count, cards } = shownIn(data, view.selected);
  const { isExpanded } = view;
  const size = isExpanded ? "large" : "small";
  const canExpand =
    view.selected !== CURRENT_ROW && cards.some(({ id }) => hasPicture(data.details[id], data.platform));
  const list = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the phone, the round and the layout say when, not what
  useEffect(() => {
    if (list.current !== null && !revealPhoneCard(list.current)) list.current.scrollTop = 0;
  }, [data.previewing, view.selected, isExpanded]);
  return (
    <section aria-label={heading} className="flex min-h-0 flex-col px-4 pt-2.5 pb-3 text-variants-body">
      <div className="flex min-w-0 shrink-0 items-center gap-1.5">
        <h3 className="flex min-w-0">
          <span title={about} className="truncate">
            <span className="font-semibold">{heading}:</span> {about}
          </span>
          {count !== "" && <span className="shrink-0 whitespace-pre text-muted-foreground"> · {count}</span>}
        </h3>
        {status !== "" && (
          <span className="inline-flex shrink-0 items-center gap-1 text-variants-meta text-muted-foreground">
            <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:hidden" />
            {status}
          </span>
        )}
        {(canExpand || isExpanded) && <ExpandButton view={view} />}
      </div>
      {cards.length === 0 && status === "" && (
        <p className="mt-2 text-variants-meta text-muted-foreground">{NO_VARIANTS}</p>
      )}
      {/* As wide as the column, with padding of its own, so no card's border or focus ring is cut. */}
      <div ref={list} className="variants-scroll -mx-4 mt-1.5 flex min-h-0 flex-col gap-2 px-4 pt-1 pb-2">
        <CardGroup data={data} label="Round variants" group={heading} cards={cards} size={size} />
        {view.selected === data.phoneRound && <VersionCards data={data} size={size} />}
      </div>
    </section>
  );
}

/** "Versions of Warm glow table": the design on the phone, then every version of it; nothing when it has none. */
function VersionCards({ data, size }: { readonly data: TreeData; readonly size: CardSize }) {
  const { versions } = data;
  if (versions === null) return null;
  const heading = `Versions of ${nameOf(data, versions.original)}`;
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="wrap-anywhere text-variants-meta text-muted-foreground">{heading}</h4>
      <CardGroup
        data={data}
        label={heading}
        group={heading}
        cards={variantsIn(data, [versions.original, ...versions.refined])}
        original={versions.original}
        size={size}
      />
    </div>
  );
}

/** Gives the section the whole column, or brings the tree back. */
function ExpandButton({ view }: { readonly view: OutlineView }) {
  const { isExpanded, setExpanded } = view;
  const label = isExpanded ? "Show rounds" : "Expand variants";
  const Icon = isExpanded ? Minimize2 : Maximize2;
  return (
    <Tooltip content={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        aria-expanded={isExpanded}
        onClick={() => setExpanded(!isExpanded)}
        className="-my-1 -mr-1.5 ml-auto size-7"
      >
        <Icon aria-hidden />
      </Button>
    </Tooltip>
  );
}
