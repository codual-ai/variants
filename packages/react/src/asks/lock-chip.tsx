import type { Keep } from "@codual/variants-core/browser";
import { ChevronDown, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { fixedLabels } from "../fixed.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Popover, PopoverTrigger } from "../ui/popover.js";
import { Tooltip } from "../ui/tooltip.js";
import { ASK_CHIP } from "./ask-chip-style.js";
import { LockSettings, type LockSettingsProps } from "./lock-settings.js";

export interface LockChipProps {
  /** What the ask in the box locks: every ask's, or a starter ask's own. */
  readonly locked: Keep;
  readonly settings: LockSettingsProps;
}

/** What the ask locks, "3 locked" or "Nothing locked", opening the settings for every ask above it. */
export function LockChip({ locked, settings }: LockChipProps) {
  const [isOpen, setOpen] = useState(false);
  const names = fixedLabels(locked);
  const isAnyLocked = names.length > 0;
  const label = isAnyLocked ? `${names.length} locked` : "Nothing locked";
  const nameList = names.join(", ");
  const Icon = isAnyLocked ? Lock : LockOpen;
  const tip = isAnyLocked ? `Locked: ${nameList}` : "Anything can change";
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <Tooltip content={isOpen ? null : tip}>
        <PopoverTrigger
          aria-label={isAnyLocked ? `${label}: ${nameList}` : label}
          className={cn(ASK_CHIP, "cursor-pointer hover:bg-accent aria-expanded:bg-accent", FOCUS_RING)}
        >
          <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          {label}
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
      </Tooltip>
      <LockSettings {...settings} />
    </Popover>
  );
}
