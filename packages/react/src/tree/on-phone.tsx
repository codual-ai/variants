import type { ReactNode } from "react";
import { cn } from "../ui/cn.js";

/** The "On phone" pill, on the round and the card the phone shows. */
export function OnPhone({
  className,
  children,
}: {
  readonly className?: string;
  readonly children?: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full border border-foreground px-1.5 text-variants-caption font-medium whitespace-nowrap text-foreground",
        className,
      )}
    >
      {children}
      On phone
    </span>
  );
}
