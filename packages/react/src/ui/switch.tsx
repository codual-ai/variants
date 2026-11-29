import type { ComponentProps } from "react";
import { FOCUS_RING } from "./button.js";
import { cn } from "./cn.js";

interface SwitchProps extends Omit<ComponentProps<"button">, "onClick" | "role"> {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}

/** An on/off switch; anything passed as children sits before the track and toggles it too. */
export function Switch({ checked, onCheckedChange, className, children, ...props }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "group cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        FOCUS_RING,
        className,
      )}
      {...props}
    >
      {children}
      <span
        aria-hidden
        className="relative h-5 w-9 shrink-0 rounded-full bg-muted inset-ring inset-ring-input transition-colors group-aria-checked:bg-foreground group-aria-checked:inset-ring-foreground"
      >
        <span className="absolute top-0.5 left-0.5 size-4 rounded-full bg-background shadow-variants-sm motion-safe:transition-transform group-aria-checked:translate-x-4" />
      </span>
    </button>
  );
}
