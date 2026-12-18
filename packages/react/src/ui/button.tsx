import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn.js";

export const FOCUS_RING =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** A pill of toggle items, such as Explore / Refine, or of tabs; items use `SEGMENT`, chosen when `on` or `active`. */
export const SEGMENTS = "inline-flex h-7 items-center rounded-full border border-border bg-muted p-0.5";
export const SEGMENT = `inline-flex h-full cursor-pointer items-center rounded-full px-3 text-variants-caption font-medium whitespace-nowrap text-muted-foreground hover:text-foreground data-[state=on]:bg-variants-raised data-[state=on]:text-foreground data-[state=on]:shadow-variants-sm data-[state=active]:bg-variants-raised data-[state=active]:text-foreground data-[state=active]:shadow-variants-sm ${FOCUS_RING}`;

export const buttonVariants = cva(
  `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-default aria-disabled:opacity-45 [&_svg]:shrink-0 ${FOCUS_RING}`,
  {
    variants: {
      variant: {
        default:
          "rounded-md bg-primary text-primary-foreground shadow-variants-sm hover:bg-primary/90 aria-disabled:hover:bg-primary",
        outline:
          "rounded-md border border-border bg-background shadow-variants-sm hover:bg-accent aria-disabled:hover:bg-background",
        secondary: "rounded-md bg-muted text-foreground hover:bg-accent aria-disabled:hover:bg-muted",
        ghost:
          "rounded-md text-muted-foreground hover:bg-accent hover:text-foreground aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground",
      },
      size: {
        default: "h-9 px-4 text-variants-body [&_svg]:size-4",
        xs: "h-7 px-2 text-variants-meta [&_svg]:size-3.5",
        sm: "h-8 px-3 text-variants-body [&_svg]:size-4",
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
