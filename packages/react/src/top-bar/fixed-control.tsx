import {
  type Aspect,
  DEFAULT_FIXED,
  type Keep,
  leavesRoom,
  NO_ROOM,
  type Selection,
} from "@codual/variants-core/browser";
import {
  ChevronDown,
  LayoutTemplate,
  Lightbulb,
  type LucideIcon,
  Palette,
  Pin,
  Route,
  Sparkles,
  Type,
} from "lucide-react";
import { useId } from "react";
import { ASPECT_ORDER, ASPECTS, fixedAspects } from "../fixed.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";

interface FixedControlProps {
  readonly fixed: Keep;
  /** What is selected, which the descriptions name. */
  readonly scope: Selection["kind"];
  readonly onFixedChange: (aspect: Aspect, isFixed: boolean) => void;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

const ICONS: Readonly<Record<Aspect, LucideIcon>> = {
  concept: Lightbulb,
  layout: LayoutTemplate,
  look: Palette,
  text: Type,
  journey: Route,
};

const labelsOf = (fixed: Keep) => fixedAspects(fixed).map((aspect) => ASPECTS[aspect].label);

/** What every ask must leave alone, whatever is selected; Codual sets aside variants that change it. */
export function FixedControl({ fixed, scope, onFixedChange, isOpen, onOpenChange }: FixedControlProps) {
  const kept = labelsOf(fixed);
  const keptText = kept.length > 0 ? kept.join(", ") : "nothing";
  const hintId = useId();
  const isLocked = (aspect: Aspect) => !fixed[aspect] && !leavesRoom({ ...fixed, [aspect]: true });
  const anyLocked = ASPECT_ORDER.some(isLocked);
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`Fixed: ${keptText}`}
        title={`Fixed: ${keptText}`}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 text-sm whitespace-nowrap shadow-variants-sm hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Pin aria-hidden className="size-4 text-muted-foreground" />
        <span className="font-medium">Fixed</span>
        <span aria-hidden className="text-muted-foreground tabular-nums">
          · {kept.length}
        </span>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent aria-label="Fixed" className="w-80 p-2">
        <h3 className="px-2 pt-1 pb-1 text-sm font-semibold">Fixed on every ask</h3>
        <p className="px-2 pb-2 text-xs text-muted-foreground">
          Variants can’t change what’s fixed. Codual checks each one and replaces any that do.
        </p>
        {ASPECT_ORDER.map((aspect) => {
          const Icon = ICONS[aspect];
          const locked = isLocked(aspect);
          return (
            <button
              key={aspect}
              type="button"
              role="switch"
              aria-checked={fixed[aspect]}
              disabled={locked}
              aria-describedby={locked ? hintId : undefined}
              onClick={() => onFixedChange(aspect, !fixed[aspect])}
              className={cn(
                "group flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
                FOCUS_RING,
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span>
                <span className="block text-sm">{ASPECTS[aspect].label}</span>
                <span className="text-xs text-muted-foreground">{ASPECTS[aspect].description(scope)}</span>
              </span>
              <span
                aria-hidden
                className="relative ml-auto h-5 w-8 shrink-0 rounded-full bg-input transition-colors group-aria-checked:bg-primary after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-background after:shadow-variants-sm after:transition-[left] group-aria-checked:after:left-4 group-aria-checked:after:bg-primary-foreground"
              />
            </button>
          );
        })}
        {anyLocked && (
          <p id={hintId} className="px-2 pt-1 text-xs text-muted-foreground">
            {NO_ROOM}
          </p>
        )}
        <p className="mt-1 flex gap-2 border-t border-border px-2 pt-2 pb-1 text-xs text-muted-foreground">
          <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          Fixed by default, to stay on brand: {labelsOf(DEFAULT_FIXED).join(", ")}.
        </p>
      </PopoverContent>
    </Popover>
  );
}
