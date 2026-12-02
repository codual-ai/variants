import { Tooltip as TooltipPrimitive } from "radix-ui";
import { type ReactNode, useState } from "react";
import { cn } from "./cn.js";
import { MENU_SURFACE } from "./popover.js";

/**
 * A short note shown when its trigger is hovered or focused; none while `content` is `null`. With `open` and
 * `onOpenChange` the caller decides, such as to answer a click.
 */
export function Tooltip({
  content,
  open,
  onOpenChange,
  children,
}: {
  readonly content: string | null;
  readonly open?: boolean | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  readonly children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const changeOpen = (next: boolean) => {
    // With nothing to say it never opens, nor opens later once it has something.
    if (next && content === null) return;
    setOpen(next);
    onOpenChange?.(next);
  };
  return (
    <TooltipPrimitive.Provider delayDuration={200} disableHoverableContent>
      {/* Kept closed with nothing to say, so the trigger points at no note; it stays mounted, keeping its focus. */}
      <TooltipPrimitive.Root open={content !== null && (open ?? isOpen)} onOpenChange={changeOpen}>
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
