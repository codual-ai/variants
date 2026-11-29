import { CARD_WIDTH, type RoundsLayout } from "./round-layout.js";

export interface TreeLinesProps {
  readonly layout: RoundsLayout;
  /** The variants from the original to the previewed one, whose lines are drawn bold. */
  readonly path: ReadonlySet<string>;
}

/** How far above its cards an open round's lines branch out. */
const BRANCH_RISE = 10;

/**
 * Each round's lines: down from the card it grew from when that card is in the row above, then across and down into
 * each of its variants; your path drawn bold.
 */
export function TreeLines({ layout, path }: TreeLinesProps) {
  const segments = layout.rows.flatMap(({ ask, isOpen }) => {
    const trunk = layout.trunks.get(ask.id);
    const trunkLines =
      trunk === undefined
        ? []
        : [
            {
              key: `${ask.id}-trunk`,
              d: `M${trunk[0].x} ${trunk[0].y} V${trunk[1].y}`,
              isOnPath: ask.variants.some((id) => path.has(id)),
            },
          ];
    if (!isOpen) return trunkLines;
    const firstCard = layout.cards.get(ask.variants[0] ?? "");
    const from = trunk?.[1].x ?? (firstCard === undefined ? undefined : firstCard.x + CARD_WIDTH / 2);
    const branches = ask.variants.flatMap((id) => {
      const card = layout.cards.get(id);
      if (card === undefined || from === undefined) return [];
      const x = card.x + CARD_WIDTH / 2;
      const y = card.y - BRANCH_RISE;
      return [{ key: id, d: `M${from} ${y} H${x} V${card.y}`, isOnPath: path.has(id) }];
    });
    return [...trunkLines, ...branches];
  });
  const ordered = [...segments.filter((line) => !line.isOnPath), ...segments.filter((line) => line.isOnPath)];
  return (
    <svg
      aria-hidden
      width={layout.width}
      height={layout.height}
      className="pointer-events-none absolute inset-0 overflow-visible fill-none"
    >
      {ordered.map((line) => (
        <path
          key={line.key}
          d={line.d}
          className={line.isOnPath ? "stroke-foreground stroke-[1.5]" : "stroke-variants-line stroke-[1.25]"}
        />
      ))}
    </svg>
  );
}
