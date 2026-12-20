import { canMove } from "../ui/motion.js";
import { revealIn } from "../ui/reveal.js";

const GLIDE: KeyframeAnimationOptions = { duration: 350, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };

/** The card of the design on the phone, as its list's item. */
const phoneCard = (scroller: HTMLElement) =>
  scroller.querySelector('[data-variant][aria-pressed="true"]')?.closest("li");

/** Scrolls `scroller` to the phone's card. Returns whether it has one. */
export function revealPhoneCard(scroller: HTMLElement): boolean {
  const card = phoneCard(scroller);
  if (!card) return false;
  revealIn(scroller, card);
  return true;
}

/** Scrolls a row of cards at once, so the phone's is in the middle, or as near as the row's ends let it. */
export function centerPhoneCard(row: HTMLElement, card = phoneCard(row)): void {
  if (!card) return;
  // One still gliding would be measured where it shows, not where it belongs.
  for (const glide of card.parentElement?.getAnimations?.() ?? []) glide.cancel();
  const view = row.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  row.scrollLeft += box.left + box.width / 2 - (view.left + view.width / 2);
}

/**
 * The same, gliding there from where the card shows, even partway through another glide. The browser's own smooth
 * scroll is too quick, and can't be slowed.
 */
export function glideToPhoneCard(row: HTMLElement): boolean {
  const card = phoneCard(row);
  if (!card) return false;
  const from = card.getBoundingClientRect().left;
  centerPhoneCard(row, card);
  const distance = from - card.getBoundingClientRect().left;
  if (distance !== 0 && canMove())
    card.parentElement?.animate([{ transform: `translateX(${distance}px)` }, { transform: "none" }], GLIDE);
  return true;
}
