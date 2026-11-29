import { MousePointer2, Route, Smartphone } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import type { Mode } from "../types.js";
import { Button, FOCUS_RING, Kbd } from "../ui/button.js";
import { cn } from "../ui/cn.js";

const MODES = [
  { value: "screen", label: "Screen", icon: Smartphone },
  { value: "flow", label: "Flow", icon: Route },
] as const;

/** Whether asks change one screen or a whole flow. */
export function ModeToggle({
  mode,
  onModeChange,
}: {
  readonly mode: Mode;
  readonly onModeChange: (mode: Mode) => void;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label="Screen or flow"
      value={mode}
      onValueChange={(value) => {
        const next = MODES.find((option) => option.value === value);
        if (next !== undefined) onModeChange(next.value);
      }}
      className="inline-flex h-8 items-center gap-0.5 rounded-md bg-muted p-0.5"
    >
      {MODES.map(({ value, label, icon: Icon }) => (
        <ToggleGroup.Item
          key={value}
          value={value}
          className={cn(
            "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground data-[state=on]:bg-variants-raised data-[state=on]:text-foreground data-[state=on]:shadow-variants-sm",
            FOCUS_RING,
          )}
        >
          <Icon aria-hidden className="size-4" />
          <span className="@max-[1279px]/workspace:sr-only">{label}</span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

interface SelectorButtonProps {
  readonly isSelecting: boolean;
  readonly onSelectingChange: (isSelecting: boolean) => void;
  /** While Find inspiration covers the phone, there's no section to select. */
  readonly disabled?: boolean;
}

/** Turns the Selector on and off; S does the same while focus is in the workspace. */
export function SelectorButton({ isSelecting, onSelectingChange, disabled }: SelectorButtonProps) {
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      aria-pressed={isSelecting}
      aria-keyshortcuts="S"
      onClick={() => onSelectingChange(!isSelecting)}
      className="aria-pressed:border-foreground aria-pressed:bg-accent"
    >
      <MousePointer2 aria-hidden />
      Selector
      <Kbd className="ml-0.5 @max-[1279px]/workspace:hidden">S</Kbd>
    </Button>
  );
}
