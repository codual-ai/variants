import { afterEach, describe, expect, it, vi } from "vitest";
import { glideToPhoneCard } from "../src/tree/phone-card.js";

const CARD_WIDTH = 100;
const VIEW_WIDTH = 150;

/** A row of three cards in too narrow a view, as laid out by a browser; jsdom has no layout. */
function rowOf(picked: number) {
  const row = document.createElement("div");
  const cards = row.appendChild(document.createElement("ul"));
  const animate = vi.fn();
  // How far a glide under way has the cards from where they belong.
  const glide = { offset: 0, cancel: vi.fn(() => (glide.offset = 0)) };
  Object.assign(cards, { animate, getAnimations: () => [glide] });
  row.getBoundingClientRect = () => new DOMRect(0, 0, VIEW_WIDTH);
  for (const index of [0, 1, 2]) {
    const item = cards.appendChild(document.createElement("li"));
    item.innerHTML = `<button data-variant="${index}" aria-pressed="${index === picked}"></button>`;
    item.getBoundingClientRect = () =>
      new DOMRect(index * CARD_WIDTH - row.scrollLeft + glide.offset, 0, CARD_WIDTH);
  }
  const startsFrom = () => animate.mock.lastCall?.[0][0].transform;
  return { row, glide, animate, startsFrom };
}

const allowMotion = (isAllowed: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: isAllowed }));

afterEach(() => vi.unstubAllGlobals());

describe("gliding to the phone's card", () => {
  it("centers it, starting from where it showed", () => {
    allowMotion(true);
    const { row, startsFrom } = rowOf(1);
    expect(glideToPhoneCard(row)).toBe(true);
    expect(row.scrollLeft).toBe(75);
    expect(startsFrom()).toBe("translateX(75px)");
  });

  it("goes on from partway through another glide", () => {
    allowMotion(true);
    const { row, glide, startsFrom } = rowOf(1);
    glide.offset = -30;
    glideToPhoneCard(row);
    expect(row.scrollLeft).toBe(75);
    expect(startsFrom()).toBe("translateX(45px)");
  });

  it("moves at once for someone who asks for less motion, and not at all without the card", () => {
    allowMotion(false);
    const { row, animate } = rowOf(1);
    glideToPhoneCard(row);
    expect(row.scrollLeft).toBe(75);
    expect(animate).not.toHaveBeenCalled();
    expect(glideToPhoneCard(rowOf(-1).row)).toBe(false);
  });
});
