import type { Variant } from "@codual/variants-core/browser";
import { LoaderCircle } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { askText, quoted, roundLabel } from "../ask-rounds.js";
import { revealIn } from "../ui/reveal.js";
import { NO_VARIANTS, roundStatus, type TreeData, variantsOf } from "./tree-data.js";
import type { OutlineView } from "./use-outline-view.js";
import { VariantCard } from "./variant-card.js";

/** What the section shows: a round, or your current screen as a round of one. */
interface Shown {
  readonly heading: string;
  /** What was asked, or your current screen's branch. */
  readonly about: string;
  readonly status: string;
  readonly cards: readonly Variant[];
}

function shownIn(data: TreeData, selected: string): Shown {
  const ask = data.outline.rounds.get(selected)?.ask;
  if (ask === undefined) {
    return { heading: "Your current screen", about: data.root.branch, status: "", cards: [data.root] };
  }
  return {
    heading: roundLabel(ask),
    about: quoted(askText(ask), ask.quickAsk === null),
    status: roundStatus(data, ask),
    cards: variantsOf(data, ask),
  };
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

/** The selected round under the tree: what was asked, and its variants as cards. It scrolls when squeezed. */
export function RoundSection({ data, view }: { readonly data: TreeData; readonly view: OutlineView }) {
  const { heading, about, status, cards } = shownIn(data, view.selected);
  const tabStop = cards.some((card) => card.id === data.shownDesign) ? data.shownDesign : cards[0]?.id;
  const scroller = useRef<HTMLElement>(null);
  const phoneCard = useRef<HTMLLIElement>(null);
  // Brings the phone's card into view, scrolling only the section, when the phone changes or the section shows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the phone's variant says when, not what
  useEffect(() => {
    if (scroller.current !== null && phoneCard.current !== null)
      revealIn(scroller.current, phoneCard.current);
  }, [data.shownDesign]);
  return (
    <section
      ref={scroller}
      aria-label={heading}
      className="min-h-0 overflow-auto px-4 pt-2.5 pb-4 text-variants-body"
    >
      <div className="flex min-w-0 items-baseline gap-1.5">
        <h3 className="shrink-0 text-variants-title">{heading}</h3>
        <span title={about} className="truncate text-muted-foreground">
          {about}
        </span>
        {status !== "" && (
          <span className="inline-flex shrink-0 items-center gap-1 text-variants-meta text-muted-foreground">
            <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:hidden" />
            {status}
          </span>
        )}
      </div>
      {cards.length === 0 && status === "" && (
        <p className="mt-2 text-variants-meta text-muted-foreground">{NO_VARIANTS}</p>
      )}
      <ul
        aria-label="Round variants"
        onKeyDown={(event) => stepCards(event, data.onPreview)}
        className="mt-3.5 grid grid-cols-3 gap-2"
      >
        {cards.map((variant, index) => (
          <li key={variant.id} ref={variant.id === data.shownDesign ? phoneCard : undefined}>
            <VariantCard
              data={data}
              variant={variant}
              place={`${index + 1} of ${cards.length}`}
              round={heading}
              isTabStop={tabStop === variant.id}
              onShowGrown={() => view.showGrownFrom(variant.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
