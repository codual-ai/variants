import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn.js";

export const FOCUS_RING =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** A row of toggle items, such as Explore / Refine; items use `SEGMENT`. */
export const SEGMENTS = "inline-flex h-8 items-center gap-0.5 rounded-md bg-muted p-0.5";
export const SEGMENT = `inline-flex h-7 cursor-pointer items-center rounded-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground data-[state=on]:bg-variants-raised data-[state=on]:text-foreground data-[state=on]:shadow-variants-sm ${FOCUS_RING}`;

export const buttonVariants = cva(
  `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0 ${FOCUS_RING}`,
  {
    variants: {
      variant: {
        default: "rounded-md bg-primary text-primary-foreground shadow-variants-sm hover:bg-primary/90",
        outline: "rounded-md border border-border bg-background shadow-variants-sm hover:bg-accent",
        secondary: "rounded-md bg-muted text-foreground hover:bg-accent",
        ghost: "rounded-md text-muted-foreground hover:bg-accent hover:text-foreground",
      },
      size: {
        default: "h-9 px-4 text-sm [&_svg]:size-4",
        xs: "h-7 px-2 text-xs [&_svg]:size-3.5",
        sm: "h-8 px-3 text-sm [&_svg]:size-4",
        icon: "size-9 [&_svg]:size-4",
        "icon-sm": "size-8 [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-flex h-5 items-center rounded border border-border bg-background px-1 font-mono text-xs font-normal text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
