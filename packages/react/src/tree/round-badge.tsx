import type { ReactNode } from "react";
import { cn } from "../ui/cn.js";
import type { OutlineView } from "./use-outline-view.js";

/** A row's number or icon in a small box, filled in on the selected row and outlined on the rounds that led to it. */
export function RoundBadge({
  view,
  round,
  className,
  children,
}: {
  readonly view: OutlineView;
  readonly round: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "mt-0.5 min-w-5.5 shrink-0 rounded-[5px] border border-border px-1.5 text-center text-variants-caption text-muted-foreground tabular-nums",
        view.ledToSelected(round) && "border-foreground text-foreground",
        view.selected === round && "border-foreground bg-foreground text-background",
        className,
      )}
    >
      {children}
    </span>
  );
}
