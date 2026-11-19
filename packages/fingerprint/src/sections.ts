import { sameList } from "./changes.js";
import { type LayoutNode, LEAF_KINDS } from "./facts.js";
import { shapeTable } from "./shapes.js";

/** Past this many sections a side, sections are matched by position, so the work stays linear. */
export const MAX_MATCHED_SECTIONS = 200;

const isContainer = (node: LayoutNode) => !LEAF_KINDS.has(node.kind);

const nameOf = (node: LayoutNode) => (node.ref === undefined ? node.kind : `${node.kind} ${node.ref}`);

/**
 * The layout choices two screens make differently. The outer containers are the roots, and below them any
 * container that, on both screens, is the only container in its parent; they are one choice. The containers
 * inside them are the sections, each compared by its skeleton (its kind, the view it shows, and the containers
 * nested in it, in order; text, images and buttons left out). Sections are matched by their longest common
 * subsequence, so adding one section is one choice, not a change to every section after it.
 */
export function sectionChoices(first: LayoutNode, second: LayoutNode): string[] {
  const skeletonOf = shapeTable(isContainer);
  const frames: [string[], string[]] = [[nameOf(first)], [nameOf(second)]];
  let [firstSections, secondSections] = [
    first.children.filter(isContainer),
    second.children.filter(isContainer),
  ];
  for (
    let [firstOnly, secondOnly] = [firstSections[0], secondSections[0]];
    firstSections.length === 1 &&
    secondSections.length === 1 &&
    firstOnly !== undefined &&
    secondOnly !== undefined;
    [firstOnly, secondOnly] = [firstSections[0], secondSections[0]]
  ) {
    frames[0].push(nameOf(firstOnly));
    frames[1].push(nameOf(secondOnly));
    [firstSections, secondSections] = [
      firstOnly.children.filter(isContainer),
      secondOnly.children.filter(isContainer),
    ];
  }
  const choices = sameList(...frames) ? [] : ["layout: the screen's outer containers"];
  const { removed, added } = unmatched(firstSections.map(skeletonOf), secondSections.map(skeletonOf));
  for (let index = 0; index < Math.max(removed.length, added.length); index++) {
    const [gone, now] = [removed[index], added[index]];
    choices.push(
      now === undefined ? `layout: section ${(gone ?? 0) + 1} removed` : `layout: section ${now + 1}`,
    );
  }
  return choices;
}

/** The indexes on each side left out of a longest common subsequence of the two, or of a match by position. */
function unmatched(
  first: readonly number[],
  second: readonly number[],
): { removed: number[]; added: number[] } {
  if (first.length > MAX_MATCHED_SECTIONS || second.length > MAX_MATCHED_SECTIONS)
    return byPosition(first, second);
  // longest[row * width + column]: the longest common subsequence of first[row..] and second[column..].
  const width = second.length + 1;
  const longest = new Uint32Array((first.length + 1) * width);
  const at = (row: number, column: number) => longest[row * width + column] ?? 0;
  for (let row = first.length - 1; row >= 0; row--) {
    for (let column = second.length - 1; column >= 0; column--) {
      longest[row * width + column] =
        first[row] === second[column]
          ? at(row + 1, column + 1) + 1
          : Math.max(at(row + 1, column), at(row, column + 1));
    }
  }
  const removed: number[] = [];
  const added: number[] = [];
  let [row, column] = [0, 0];
  while (row < first.length || column < second.length) {
    if (row < first.length && column < second.length && first[row] === second[column]) {
      row++;
      column++;
    } else if (
      column >= second.length ||
      (row < first.length && at(row + 1, column) >= at(row, column + 1))
    ) {
      removed.push(row++);
    } else {
      added.push(column++);
    }
  }
  return { removed, added };
}

function byPosition(
  first: readonly number[],
  second: readonly number[],
): { removed: number[]; added: number[] } {
  const removed: number[] = [];
  const added: number[] = [];
  for (let index = 0; index < Math.max(first.length, second.length); index++) {
    if (first[index] === second[index]) continue;
    if (index < first.length) removed.push(index);
    if (index < second.length) added.push(index);
  }
  return { removed, added };
}
