import type { Variant } from "@codual/variants-core/browser";
import { LoaderCircle, Maximize2, Minimize2 } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { askText, roundLabel } from "../ask-rounds.js";
import { variantCount } from "../ask-summary.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { revealIn } from "../ui/reveal.js";
import { Tooltip } from "../ui/tooltip.js";
import { hasPicture } from "../variant-state.js";
import { NO_VARIANTS, roundStatus, type TreeData, variantsOf } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";
import { VariantCard } from "./variant-card.js";

/**
 * As many cards to a row as the column fits: three under the tree at its usual widths, two when it has the column to
 * itself. `auto-fill` keeps one or two from stretching across.
 */
const COLUMNS = {
  small: "grid-cols-[repeat(auto-fill,minmax(min(120px,100%),1fr))] gap-2",
  large: "grid-cols-[repeat(auto-fill,minmax(min(168px,100%),1fr))] gap-3",
} as const;

/** What the section shows: a round, or your current screen as a round of one. */
interface Shown {
  readonly heading: string;
  /** What was asked, or your current screen's branch. */
  readonly about: string;
  /** "1 of 3 ready" while the round is being made, or nothing. */
  readonly status: string;
  /** "3 variants" once the round is done and has some, or nothing. */
  readonly count: string;
  readonly cards: readonly Variant[];
}

function shownIn(data: TreeData, selected: string): Shown {
  const ask = data.outline.rounds.get(selected)?.ask;
  if (ask === undefined) {
    const { branch } = data.root;
    return { heading: "Your current screen", about: branch, status: "", count: "", cards: [data.root] };
  }
  const status = roundStatus(data, ask);
  const cards = variantsOf(data, ask);
  const count = status === "" && cards.length > 0 ? variantCount(cards.length) : "";
  return { heading: roundLabel(ask), about: askText(ask), status, count, cards };
}

/** ← → step along the round's cards, putting each on the phone, as the tree's cards always did. */
function stepCards(event: KeyboardEvent<HTMLUListElement>, onPreview: (variantId: string) => void) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const focused = event.target instanceof HTMLElement ? event.target.dataset.variant : undefined;
  if (step === undefined || focused === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  const cards = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-variant]")];
  const next = cards[cards.findIndex((card) => card.dataset.variant === focused) + step];
  if (next?.dataset.variant === undefined) return;
  event.preventDefault();
  next.focus();
  if (next.getAttribute("aria-disabled") !== "true") onPreview(next.dataset.variant);
}

/**
 * The selected round under the tree: what was asked, and its variants as cards. Expanded, it takes the tree's
 * place, with larger cards. Only the cards scroll.
 */
export function RoundSection({ data, view }: { readonly data: TreeData; readonly view: OutlineView }) {
  const { heading, about, status, count, cards } = shownIn(data, view.selected);
  const { isExpanded } = view;
  const size = isExpanded ? "large" : "small";
  const tabStop = cards.some((card) => card.id === data.shownDesign) ? data.shownDesign : cards[0]?.id;
  const canExpand =
    view.selected !== CURRENT_ROW && cards.some(({ id }) => hasPicture(data.details[id], data.platform));
  const list = useRef<HTMLUListElement>(null);
  const phoneCard = useRef<HTMLLIElement>(null);
  // Brings the phone's card into view, scrolling only the list, when the phone or the layout changes or the section
  // shows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the phone's variant and the layout say when, not what
  useEffect(() => {
    if (list.current !== null && phoneCard.current !== null) revealIn(list.current, phoneCard.current);
  }, [data.shownDesign, isExpanded]);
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
      <ul
        ref={list}
        aria-label="Round variants"
        onKeyDown={(event) => stepCards(event, data.onPreview)}
        className={cn(
          // As wide as the column, with padding of its own, so no card's border or focus ring is cut.
          "variants-scroll -mx-4 mt-1.5 grid min-h-0 px-4 pt-1 pb-2",
          COLUMNS[size],
        )}
      >
        {cards.map((variant, index) => (
          <li key={variant.id} ref={variant.id === data.shownDesign ? phoneCard : undefined}>
            <VariantCard
              data={data}
              variant={variant}
              place={`${index + 1} of ${cards.length}`}
              round={heading}
              isTabStop={tabStop === variant.id}
              size={size}
            />
          </li>
        ))}
      </ul>
    </section>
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
