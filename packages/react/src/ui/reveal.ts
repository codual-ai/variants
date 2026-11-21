const MARGIN = 12;

/**
 * Scrolls `scroller`, and only it, just enough to show `element`. Unlike `scrollIntoView`, the host page and
 * other scrolling ancestors stay where they are.
 */
export function revealIn(scroller: HTMLElement, element: HTMLElement): void {
  const view = scroller.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  if (box.top < view.top) scroller.scrollTop += box.top - view.top - MARGIN;
  else if (box.bottom > view.bottom) scroller.scrollTop += box.bottom - view.bottom + MARGIN;
  if (box.left < view.left) scroller.scrollLeft += box.left - view.left - MARGIN;
  else if (box.right > view.right) scroller.scrollLeft += box.right - view.right + MARGIN;
}
