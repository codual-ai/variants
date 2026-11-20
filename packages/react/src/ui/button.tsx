import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn.js";

export const FOCUS_RING =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const buttonVariants = cva(
  `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0 ${FOCUS_RING}`,
  {
    variants: {
      variant: {
        outline:
          "rounded-md border border-border bg-background text-foreground shadow-xs hover:border-input hover:bg-accent",
        primary: "rounded-md border border-primary bg-primary text-primary-foreground hover:bg-primary/85",
        ghost: "rounded-md text-muted-foreground hover:bg-accent hover:text-foreground",
        chip: "rounded-full border border-border bg-background text-foreground hover:border-input hover:bg-accent",
      },
      size: {
        default: "h-8 px-3 text-[13px]",
        sm: "h-7 px-2.5 text-[12.5px]",
        icon: "size-[30px]",
      },
    },
    defaultVariants: { variant: "outline", size: "default" },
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
      className={cn(
        "inline-flex h-[18px] items-center rounded border border-border bg-background px-[5px] font-mono text-[10.5px] font-normal text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
