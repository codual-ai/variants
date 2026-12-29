import { MousePointer2, Route, Smartphone } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import type { ReactNode } from "react";
import { unless } from "../asks/round-actions.js";
import { type ChoiceProps, ListedRegions } from "../stage/regions.js";
import type { Mode } from "../types.js";
import { Button, SEGMENT, SEGMENT_IN_BAR, SEGMENTS } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Kbd } from "../ui/kbd.js";
import { Popover, PopoverAnchor, PopoverContent } from "../ui/popover.js";
import { Tooltip } from "../ui/tooltip.js";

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
      className={SEGMENTS}
    >
      {MODES.map(({ value, label, icon: Icon }) => (
        <ToggleGroup.Item key={value} value={value} className={cn(SEGMENT, SEGMENT_IN_BAR, "gap-2")}>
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
  /** Why it's off while it can still be pointed at, such as while comparing; `null` when it's on. */
  readonly off: string | null;
  /** The sections only the code locates, listed beside the button while selecting, so the phone stays clear. */
  readonly sections: ChoiceProps;
}

/** Turns the Selector on and off; S does the same while focus is in the workspace. */
export function SelectorButton({
  isSelecting,
  onSelectingChange,
  disabled,
  off,
  sections,
}: SelectorButtonProps) {
  return (
    <SectionsPopover isSelecting={isSelecting} onSelectingChange={onSelectingChange} sections={sections}>
      <SelectorToggle
        isSelecting={isSelecting}
        onSelectingChange={onSelectingChange}
        off={off}
        {...(disabled !== undefined && { disabled })}
      />
    </SectionsPopover>
  );
}

interface SectionsPopoverProps
  extends Pick<SelectorButtonProps, "isSelecting" | "onSelectingChange" | "sections"> {
  /** The button it opens from. */
  readonly children: ReactNode;
}

/** The sections only the code locates, beside the Selector's button while selecting; closing it ends selecting. */
export function SectionsPopover({
  isSelecting,
  onSelectingChange,
  sections,
  children,
}: SectionsPopoverProps) {
  const hasList = sections.regions.some((region) => region.rect === null);
  return (
    <Popover open={isSelecting && hasList} onOpenChange={(isOpen) => !isOpen && onSelectingChange(false)}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-60"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <p className="px-3 pt-3 pb-1 text-variants-meta text-muted-foreground">Select a section</p>
        <ListedRegions {...sections} />
      </PopoverContent>
    </Popover>
  );
}

function SelectorToggle({
  isSelecting,
  onSelectingChange,
  disabled,
  off,
  ...rest
}: Omit<SelectorButtonProps, "sections">) {
  return (
    <Tooltip content={off}>
      <Button
        {...rest}
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-pressed={isSelecting}
        aria-keyshortcuts="S"
        {...unless(off !== null, () => onSelectingChange(!isSelecting))}
        className="aria-pressed:border-foreground aria-pressed:bg-accent"
      >
        <MousePointer2 aria-hidden />
        Selector
        <Kbd keys="S" className="ml-1 @max-[1279px]/workspace:hidden" />
      </Button>
    </Tooltip>
  );
}
