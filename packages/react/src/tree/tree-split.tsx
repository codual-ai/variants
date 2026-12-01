import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../ui/cn.js";

/** How much of the column the tree may be given, in percent. */
const SHARE = { min: 20, max: 80 } as const;
const KEY_STEP = 5;
const withinLimits = (share: number) => Math.min(SHARE.max, Math.max(SHARE.min, share));

interface TreeSplitProps {
  readonly tree: ReactNode;
  readonly section: ReactNode;
  /** Whether the section has the whole column, hiding the tree and the bar. */
  readonly isExpanded: boolean;
  /** The tree's share of the column, in percent; `null` until the person resizes it. */
  readonly share: number | null;
  readonly onShareChange: (share: number) => void;
}

/**
 * The tree above the round section. The section takes the height it needs and the tree the rest, until the bar between
 * them is dragged, or focused and moved with ↑ ↓ Home End.
 */
export function TreeSplit(props: TreeSplitProps) {
  const { tree, section, isExpanded, share, onShareChange } = props;
  const top = useRef<HTMLDivElement>(null);
  const [fitted, setFitted] = useState<number>(SHARE.max);
  useEffect(() => {
    const element = top.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      const column = element.parentElement?.clientHeight ?? 0;
      if (column > 0) setFitted(withinLimits((element.offsetHeight / column) * 100));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const now = share ?? fitted;
  const resize = (wanted: number) => {
    const next = withinLimits(wanted);
    if (next !== now) onShareChange(next);
  };

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const column = event.currentTarget.parentElement?.getBoundingClientRect();
    if (column === undefined || column.height === 0) return;
    resize(((event.clientY - column.top) / column.height) * 100);
  };
  const keys: Readonly<Record<string, number>> = {
    ArrowUp: now - KEY_STEP,
    ArrowDown: now + KEY_STEP,
    Home: SHARE.min,
    End: SHARE.max,
  };
  const press = (event: KeyboardEvent) => {
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    resize(next);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={top}
        // Hidden, not unmounted, so it comes back as it was.
        hidden={isExpanded}
        style={share === null ? undefined : { flexBasis: `${share}%` }}
        className={share === null ? "min-h-[44%] flex-1" : "min-h-0 shrink-0 grow-0"}
      >
        {tree}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a resizable split is a focusable separator, which <hr> can't be */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the tree"
        hidden={isExpanded}
        aria-valuemin={SHARE.min}
        aria-valuemax={SHARE.max}
        aria-valuenow={Math.round(now)}
        tabIndex={0}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onKeyDown={press}
        className={cn(
          "relative z-10 h-2.5 shrink-0 cursor-row-resize touch-none border-t border-border outline-none focus-visible:ring-2 focus-visible:ring-ring",
          // Its target is taller than it looks.
          "before:absolute before:inset-x-0 before:-inset-y-2",
          "after:absolute after:top-1 after:left-1/2 after:h-0.75 after:w-9 after:-translate-x-1/2 after:rounded-full after:bg-ring",
        )}
      />
      <div className={cn("flex min-h-0 flex-col", share !== null && "flex-1")}>{section}</div>
    </div>
  );
}
