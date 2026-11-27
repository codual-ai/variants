import type { Ask } from "../types.js";
import { BRANCH_RISE, CARD_WIDTH, type RoundsLayout } from "./round-layout.js";

export interface TreeLinesProps {
  readonly asks: readonly Ask[];
  readonly layout: RoundsLayout;
  /** The variants from the original to the previewed one, whose lines are drawn bold. */
  readonly path: ReadonlySet<string>;
}

/** Each round's lines: down from its parent, across, and down into each variant; your path drawn bold. */
export function TreeLines({ asks, layout, path }: TreeLinesProps) {
  const segments = asks.flatMap((ask) => {
    const parent = layout.parents.get(ask.id);
    if (parent === undefined) return [];
    const top = layout.cards.get(ask.variants[0] ?? "")?.y ?? parent.y;
    const branchY = top - BRANCH_RISE;
    const trunk = {
      key: `${ask.id}-trunk`,
      d: `M${parent.x} ${parent.y} V${branchY}`,
      isOnPath: ask.variants.some((id) => path.has(id)),
    };
    const branches = ask.variants.flatMap((id) => {
      const card = layout.cards.get(id);
      if (card === undefined) return [];
      const x = card.x + CARD_WIDTH / 2;
      return [{ key: id, d: `M${parent.x} ${branchY} H${x} V${card.y}`, isOnPath: path.has(id) }];
    });
    return [trunk, ...branches];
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
