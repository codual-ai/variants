import type { Aspect, Keep } from "@variance/core/browser";
import {
  ChevronDown,
  LayoutTemplate,
  type LucideIcon,
  Palette,
  Pin,
  Route,
  Sparkles,
  Type,
} from "lucide-react";
import { ASPECT_DESCRIPTIONS, ASPECT_LABELS, ASPECTS, DEFAULT_KEEP, keptAspects } from "../keep.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";

interface KeepControlProps {
  readonly keep: Keep;
  readonly onKeepChange: (keep: Keep) => void;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

const ICONS: Readonly<Record<Aspect, LucideIcon>> = {
  layout: LayoutTemplate,
  look: Palette,
  text: Type,
  journey: Route,
};

const labelsOf = (keep: Keep) => keptAspects(keep).map((aspect) => ASPECT_LABELS[aspect]);

/** What every ask must leave alone, whatever is selected; Variance sets aside variants that change it. */
export function KeepControl({ keep, onKeepChange, isOpen, onOpenChange }: KeepControlProps) {
  const kept = labelsOf(keep);
  const keptText = kept.length > 0 ? kept.join(", ") : "nothing";
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`Fixed: ${keptText}`}
        title={`Fixed: ${keptText}`}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-[7px] rounded-md border border-border bg-background px-2.5 text-[12.5px] whitespace-nowrap shadow-xs hover:border-input hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Pin aria-hidden className="size-3.5 text-muted-foreground" />
        <span className="font-medium text-muted-foreground">Fixed</span>
        <b aria-hidden className="font-medium tabular-nums">
          · {kept.length}
        </b>
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent aria-label="Fixed" className="w-80 p-1.5">
        <h3 className="px-2.5 pt-2 pb-1.5 text-[13px] font-semibold">Fixed on every ask</h3>
        <p className="px-2.5 pb-2 text-xs text-muted-foreground">
          Variants can’t change what’s fixed. Variance checks the code and skips any that do.
        </p>
        {ASPECTS.map((aspect) => {
          const Icon = ICONS[aspect];
          return (
            <button
              key={aspect}
              type="button"
              role="switch"
              aria-checked={keep[aspect]}
              onClick={() => onKeepChange({ ...keep, [aspect]: !keep[aspect] })}
              className={cn(
                "group flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-accent",
                FOCUS_RING,
              )}
            >
              <Icon aria-hidden className="size-[15px] shrink-0" />
              <span>
                <b className="block text-[13px] font-medium">{ASPECT_LABELS[aspect]}</b>
                <span className="text-[11.5px] text-muted-foreground">{ASPECT_DESCRIPTIONS[aspect]}</span>
              </span>
              <span
                aria-hidden
                className="relative ml-auto h-[18px] w-8 shrink-0 rounded-full bg-input transition-colors group-aria-checked:bg-primary after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-background after:shadow-sm after:transition-[left] group-aria-checked:after:left-4 group-aria-checked:after:bg-primary-foreground"
              />
            </button>
          );
        })}
        <p className="mx-1 mt-1.5 mb-0.5 flex gap-1.5 border-t border-border px-2 pt-2 pb-1 text-[11.5px] text-muted-foreground">
          <Sparkles aria-hidden className="mt-0.5 size-[13px] shrink-0" />
          Fixed by default, to stay on brand: {labelsOf(DEFAULT_KEEP).join(", ")}.
        </p>
      </PopoverContent>
    </Popover>
  );
}
