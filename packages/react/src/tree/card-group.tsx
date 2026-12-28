import type { Variant } from "@codual/variants-core/browser";
import type { KeyboardEvent } from "react";
import { cn } from "../ui/cn.js";
import { nameOf, type TreeData } from "./tree-data.js";
import { type CardSize, glides, VariantCard } from "./variant-card.js";

/**
 * As many cards to a row as the panel fits at its usual widths: four small ones, three medium ones, two or three large
 * ones. `auto-fill` keeps one or two from stretching across. A `row` is one line of medium ones, which scrolls
 * sideways, so they keep their size however narrow the panel. A `tallRow`'s are as tall as there's room for.
 */
export const CARD_COLUMNS = {
  small: "grid-cols-[repeat(auto-fill,minmax(min(120px,100%),1fr))] gap-2",
  medium: "grid-cols-[repeat(auto-fill,minmax(min(120px,100%),1fr))] gap-3",
  row: "w-max auto-cols-[124px] grid-flow-col gap-3",
  tallRow: "variants-tall-row w-max grid-flow-col gap-3",
  large: "grid-cols-[repeat(auto-fill,minmax(min(168px,100%),1fr))] gap-3",
} as const satisfies Record<CardSize, string>;

/**
 * ← → step along a list's cards that show, putting each on the phone. `isGliding` says the list glides to the one
 * picked itself.
 */
export function stepCards(
  event: KeyboardEvent<HTMLUListElement>,
  onPreview: (variantId: string) => void,
  isGliding = false,
) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const focused = event.target instanceof HTMLElement ? event.target.dataset.variant : undefined;
  if (step === undefined || focused === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  const cards = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(":scope > li:not([inert]) [data-variant]"),
  ];
  const next = cards[cards.findIndex((card) => card.dataset.variant === focused) + step];
  if (next?.dataset.variant === undefined) return;
  event.preventDefault();
  const isOff = next.getAttribute("aria-disabled") === "true";
  next.focus({ preventScroll: isGliding && !isOff && next.ariaPressed !== "true" });
  if (!isOff) onPreview(next.dataset.variant);
}

/** What the first card of a round, or of a design's versions, is called. */
export const ORIGINAL = "Original";

/** What a round's cards start with: the screen it grew from, which isn't one of its variants. */
interface Original {
  readonly variant: Variant;
  /** Puts it on the phone, keeping its round selected. */
  readonly onPreview: (variantId: string) => void;
}

interface CardGroupProps {
  readonly data: TreeData;
  /** What the list is, and what its cards say they're in: "Round variants", "Round 2". */
  readonly label: string;
  readonly group: string;
  readonly cards: readonly Variant[];
  /** What each card is called; its name unless said. */
  readonly labelOf?: ((variant: Variant) => string) | undefined;
  readonly size: CardSize;
  /** Shown first, called "Original", and not counted in the cards' places. */
  readonly original?: Original | undefined;
}

/** Variants as cards, one Tab stop, which ← → step along. */
export function CardGroup({ data, label, group, cards, labelOf, size, original }: CardGroupProps) {
  const { previewing } = data;
  const preview = (variantId: string) =>
    (variantId === original?.variant.id ? original.onPreview : data.onPreview)(variantId);
  const listed = original === undefined ? cards : [original.variant, ...cards];
  const tabStop = listed.some(({ id }) => id === previewing) ? previewing : listed[0]?.id;
  const card = (variant: Variant, cardLabel: string, place?: string) => (
    <li key={variant.id}>
      <VariantCard
        data={data}
        variant={variant}
        label={cardLabel}
        group={group}
        isTabStop={tabStop === variant.id}
        size={size}
        onPreview={preview}
        place={place}
      />
    </li>
  );
  return (
    <ul
      aria-label={label}
      onKeyDown={(event) => stepCards(event, preview, glides(size, data))}
      className={cn("grid", CARD_COLUMNS[size])}
    >
      {original !== undefined && card(original.variant, ORIGINAL)}
      {cards.map((variant, index) =>
        card(variant, labelOf?.(variant) ?? nameOf(data, variant.id), `${index + 1} of ${cards.length}`),
      )}
    </ul>
  );
}
