import type { Rect, ScreenElement } from "@codual/variants-render";
import type { RegionRecord } from "../api.js";
import { areaName, listedNames } from "./region-names.js";

/** One of a screen's parts with its code, so elements drawn by that code can be found in it. */
export interface CodePart {
  readonly id: string;
  /** The name Codual's reading of the code gave it, such as "Plans"; shown only in the list fallback. */
  readonly label: string;
  readonly code: string;
}

/**
 * The Selector's regions. With elements from the rendered screen, each part whose code drew some of them is placed
 * over them, and every other element is an area of its own; parts not on screen aren't offered. Without elements
 * (a renderer that can't tell), the parts are listed, as before.
 */
export function placedRegions(
  parts: readonly CodePart[],
  elements: readonly ScreenElement[],
  variantId: string,
): RegionRecord[] {
  if (elements.length === 0) return listedRegions(parts);
  const drawnBy = new Map<string, ScreenElement[]>();
  const areas: RegionRecord[] = [];
  const repeated = repeatedNames(elements);
  elements.forEach((element, index) => {
    const part = isRepeated(element, repeated) ? undefined : partDrawing(element, parts);
    if (part === undefined) {
      areas.push({
        // Named by the variant too, so a selection never carries over to another variant's different area.
        id: `${variantId}:area-${index + 1}`,
        label: areaName(element.rect, element.label, elements) ?? null,
        rect: element.rect,
        inCode: false,
      });
      return;
    }
    drawnBy.set(part.id, [...(drawnBy.get(part.id) ?? []), element]);
  });
  const placed = [...drawnBy].map(([id, drawn]): RegionRecord => {
    const rect = enclosing(drawn.map((element) => element.rect));
    const ownLabel = drawn.length === 1 ? drawn[0]?.label : undefined;
    return { id, label: areaName(rect, ownLabel, elements) ?? null, rect, inCode: true };
  });
  return [...placed, ...areas];
}

/** The parts as the Selector lists them when nothing places them on the screen. */
export function listedRegions(parts: readonly Pick<CodePart, "id" | "label">[]): RegionRecord[] {
  const names = listedNames(parts.map(({ label }) => label));
  return parts.map(({ id }, index) => ({
    id,
    label: names[index] ?? null,
    rect: null,
    inCode: true,
  }));
}

/** The labels and identifiers more than one element has, which can't tell which code drew which. */
function repeatedNames(elements: readonly ScreenElement[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const name of elements.flatMap(namesOf)) {
    if (seen.has(name)) repeated.add(name);
    seen.add(name);
  }
  return repeated;
}

const isRepeated = (element: ScreenElement, repeated: ReadonlySet<string>) =>
  namesOf(element).some((name) => repeated.has(name));

const namesOf = (element: ScreenElement): string[] =>
  [element.identifier, element.label].filter((name): name is string => name !== undefined && name !== "");

/**
 * The most specific part whose code names the element as a string: by its identifier first, then its label; if any.
 */
export function partDrawing(element: ScreenElement, parts: readonly CodePart[]): CodePart | undefined {
  for (const name of namesOf(element)) {
    const naming = parts.filter((part) => part.code.includes(JSON.stringify(name)));
    if (naming.length > 0) return naming.sort((left, right) => left.code.length - right.code.length)[0];
  }
  return undefined;
}

/** The smallest box around all of `rects`. */
function enclosing(rects: readonly Rect[]): Rect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}
