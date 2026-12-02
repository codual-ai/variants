import type { Variant } from "@codual/variants-core/browser";
import type { KeyboardEvent } from "react";
import { cn } from "../ui/cn.js";
import { revealIn } from "../ui/reveal.js";
import { nameOf, type TreeData } from "./tree-data.js";
import { VariantCard } from "./variant-card.js";

/**
 * As many cards to a row as the panel fits at its usual widths: four small ones, three large ones. `auto-fill` keeps one
 * or two from stretching across.
 */
const COLUMNS = {
  small: "grid-cols-[repeat(auto-fill,minmax(min(120px,100%),1fr))] gap-2",
  large: "grid-cols-[repeat(auto-fill,minmax(min(168px,100%),1fr))] gap-3",
} as const;

export type CardSize = keyof typeof COLUMNS;

/** ← → step along a list's cards that show, putting each on the phone. */
export function stepCards(event: KeyboardEvent<HTMLUListElement>, onPreview: (variantId: string) => void) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const focused = event.target instanceof HTMLElement ? event.target.dataset.variant : undefined;
  if (step === undefined || focused === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  const cards = [...event.currentTarget.querySelectorAll<HTMLElement>("li:not([inert]) [data-variant]")];
  const next = cards[cards.findIndex((card) => card.dataset.variant === focused) + step];
  if (next?.dataset.variant === undefined) return;
  event.preventDefault();
  next.focus();
  if (next.getAttribute("aria-disabled") !== "true") onPreview(next.dataset.variant);
}

/** Scrolls `scroller` to the phone's card, the one just used when both groups have it. Returns whether either does. */
export function revealPhoneCard(scroller: HTMLElement): boolean {
  const cards = [...scroller.querySelectorAll<HTMLElement>('[data-variant][aria-pressed="true"]')];
  const card = cards.find((each) => each === document.activeElement) ?? cards[0];
  const item = card?.closest("li");
  if (!item) return false;
  revealIn(scroller, item);
  return true;
}

interface CardGroupProps {
  readonly data: TreeData;
  /** What the list is, and what its cards say they're in: "Round variants", "Round 2". */
  readonly label: string;
  readonly group: string;
  readonly cards: readonly Variant[];
  /** The one its group calls "Original". */
  readonly original?: string;
  readonly size: CardSize;
}

/** Variants as cards, one Tab stop, which ← → step along. */
export function CardGroup({ data, label, group, cards, original, size }: CardGroupProps) {
  const { previewing, onPreview } = data;
  const tabStop = cards.some(({ id }) => id === previewing) ? previewing : cards[0]?.id;
  return (
    <ul
      aria-label={label}
      onKeyDown={(event) => stepCards(event, onPreview)}
      className={cn("grid", COLUMNS[size])}
    >
      {cards.map((variant, index) => (
        <li key={variant.id}>
          <VariantCard
            data={data}
            variant={variant}
            label={variant.id === original ? "Original" : nameOf(data, variant.id)}
            place={`${index + 1} of ${cards.length}`}
            group={group}
            isTabStop={tabStop === variant.id}
            size={size}
          />
        </li>
      ))}
    </ul>
  );
}
