import { Popover as PopoverPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "./cn.js";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export const MENU_SURFACE =
  "z-50 rounded-[10px] border border-border bg-popover text-popover-foreground shadow-[0_2px_4px_rgb(0_0_0/.04),0_12px_32px_rgb(0_0_0/.08)] outline-none";

export function PopoverContent({
  className,
  align = "start",
  sideOffset = 6,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(MENU_SURFACE, className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
