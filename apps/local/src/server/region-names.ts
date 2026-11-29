import type { Rect, ScreenElement } from "@codual/variants-render";

/** Words code uses for containers, which never name a part for the person looking at the screen. */
const GENERIC_WORDS: ReadonlySet<string> = new Set([
  "body",
  "box",
  "column",
  "container",
  "content",
  "element",
  "frame",
  "group",
  "hstack",
  "item",
  "layout",
  "list",
  "main",
  "root",
  "row",
  "section",
  "spacer",
  "stack",
  "view",
  "vstack",
  "wrapper",
  "zstack",
]);
const MAX_LABEL_CHARS = 40;
const MAX_TEXT_CHARS = 20;
const MAX_TEXTS = 2;
const ROUNDING = 1e-6;
const WORDS = /[\s_-]+/;
const SHOWN_TEXT: ReadonlySet<ScreenElement["role"]> = new Set(["text", "header"]);

/** Whether a name is only a container word, such as "Element", "content" or "VStack". */
export function isGenericName(name: string): boolean {
  const words = name.trim().toLowerCase().split(WORDS).filter(Boolean);
  return words.length === 0 || words.every((word) => GENERIC_WORDS.has(word));
}

const THIRDS = ["Top", "Middle", "Bottom"] as const;

/**
 * Names for the Selector's list of code parts, in screen order: each part's own name, or, where the code calls it
 * something generic, where it sits on the screen ("Top area", "Middle area", "Middle area 2").
 */
export function listedNames(codeLabels: readonly string[]): string[] {
  const used = new Map<string, number>();
  return codeLabels.map((label, index) => {
    if (!isGenericName(label)) return label;
    const area = `${THIRDS[Math.min(2, Math.floor((index * 3) / codeLabels.length))]} area`;
    const count = (used.get(area) ?? 0) + 1;
    used.set(area, count);
    return count === 1 ? area : `${area} ${count}`;
  });
}

/**
 * A name for an area of the screen only when it's clear: the developer's accessibility label, or up to two short
 * texts shown inside it ("DECK" and "DISCARD" make "Deck & discard"). `undefined` when neither is clear.
 */
export function areaName(
  rect: Rect,
  label: string | undefined,
  elements: readonly ScreenElement[],
): string | undefined {
  if (label !== undefined && label.length <= MAX_LABEL_CHARS && !isGenericName(label)) return label;
  const texts = shownTexts(rect, elements);
  if (texts.length === 0 || texts.length > MAX_TEXTS) return undefined;
  return sentenceCase(texts.join(" & "));
}

function shownTexts(rect: Rect, elements: readonly ScreenElement[]): string[] {
  const texts = elements
    .filter((element) => SHOWN_TEXT.has(element.role) && contains(rect, element.rect))
    .map((element) => element.label?.trim() ?? "")
    .filter((text) => text !== "" && text.length <= MAX_TEXT_CHARS && !isGenericName(text));
  return [...new Set(texts)];
}

/** Whether `outer` holds all of `inner`, allowing for rounding in fractions. */
function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - ROUNDING &&
    inner.y >= outer.y - ROUNDING &&
    inner.x + inner.width <= outer.x + outer.width + ROUNDING &&
    inner.y + inner.height <= outer.y + outer.height + ROUNDING
  );
}

const sentenceCase = (text: string) => {
  const lower = text.toLowerCase();
  return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
};
