import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "./cn.js";
import { MENU_SURFACE } from "./popover.js";

/** A short note shown when its trigger is hovered or focused; none while `content` is `null`. */
export function Tooltip({
  content,
  children,
}: {
  readonly content: string | null;
  readonly children: ReactNode;
}) {
  return (
    <TooltipPrimitive.Provider delayDuration={200} disableHoverableContent>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        {content !== null && (
          <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
              data-variants-note=""
              sideOffset={6}
              className={cn(
                MENU_SURFACE,
                "max-w-60 px-2.5 py-1.5 text-variants-meta text-popover-foreground",
              )}
            >
              {content}
            </TooltipPrimitive.Content>
          </TooltipPrimitive.Portal>
        )}
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
