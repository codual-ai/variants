import { Popover as PopoverPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "./cn.js";
import { WORKSPACE_LAYER } from "./layer.js";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

export const MENU_SURFACE =
  "z-50 rounded-lg border border-border bg-popover text-popover-foreground shadow-variants-lg outline-none";

export function PopoverContent({
  className,
  align = "start",
  sideOffset = 6,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        {...WORKSPACE_LAYER}
        align={align}
        sideOffset={sideOffset}
        className={cn(MENU_SURFACE, className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
