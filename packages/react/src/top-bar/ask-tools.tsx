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
      aria-label="Mode"
      value={mode}
      onValueChange={(value) => {
        const next = MODES.find((option) => option.value === value);
        if (next !== undefined) onModeChange(next.value);
      }}
      className="inline-flex gap-0.5 rounded-lg border border-border bg-muted p-[3px]"
    >
      {MODES.map(({ value, label, icon: Icon }) => (
        <ToggleGroup.Item
          key={value}
          value={value}
          className={cn(
            "inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[5px] px-2.5 text-[12.5px] font-medium whitespace-nowrap text-muted-foreground hover:text-foreground data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgb(0_0_0/.08)] data-[state=on]:ring-1 data-[state=on]:ring-border",
            FOCUS_RING,
          )}
        >
          <Icon aria-hidden className="size-[13px]" />
          {label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

interface SelectorButtonProps {
  readonly isSelecting: boolean;
  readonly onSelectingChange: (isSelecting: boolean) => void;
}

/** Turns the Selector on and off; S does the same while focus is in the workspace. */
export function SelectorButton({ isSelecting, onSelectingChange }: SelectorButtonProps) {
  return (
    <Button
      aria-pressed={isSelecting}
      aria-keyshortcuts="S"
      onClick={() => onSelectingChange(!isSelecting)}
      className="aria-pressed:border-foreground aria-pressed:bg-accent"
    >
      <MousePointer2 aria-hidden className="size-3.5" />
      Selector
      <Kbd className="ml-0.5">S</Kbd>
    </Button>
  );
}
