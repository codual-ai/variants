import {
  type Aspect,
  DEFAULT_FIXED,
  type Keep,
  leavesRoom,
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
import { ASPECT_ORDER, ASPECTS, fixedLabels } from "../fixed.js";
import { buttonVariants } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";
import { Switch } from "../ui/switch.js";

/** Why a row can't be fixed: it's the last of Layout, Colors & type and Text left free. */
export const NEEDS_ROOM = "Stays free so there’s room to explore";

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

/** What every ask must leave alone, whatever is selected; Codual sets aside variants that change it. */
export function FixedControl({ fixed, scope, onFixedChange, isOpen, onOpenChange }: FixedControlProps) {
  const kept = fixedLabels(fixed);
  const keptText = kept.length > 0 ? kept.join(", ") : "nothing";
  const isLocked = (aspect: Aspect) => !fixed[aspect] && !leavesRoom({ ...fixed, [aspect]: true });
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`Fixed: ${keptText}`}
        title={`Fixed: ${keptText}`}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-2")}
      >
        <Pin aria-hidden className="size-4 text-muted-foreground" />
        Fixed
        <span aria-hidden className="text-muted-foreground tabular-nums">
          · {kept.length}
        </span>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent aria-label="Fixed" className="w-80 p-2">
        <h3 className="px-3 pt-2 text-variants-body font-semibold">Fixed on every ask</h3>
        <p className="px-3 pb-2 text-variants-meta text-muted-foreground">Variants keep these the same.</p>
        {ASPECT_ORDER.map((aspect) => (
          <FixedRow
            key={aspect}
            aspect={aspect}
            scope={scope}
            isFixed={fixed[aspect]}
            isLocked={isLocked(aspect)}
            onFixedChange={onFixedChange}
          />
        ))}
        <p className="mt-1 flex items-center gap-2 border-t border-border px-3 pt-2 pb-1 text-variants-meta text-muted-foreground">
          <Sparkles aria-hidden className="size-3.5 shrink-0" />
          Fixed by default: {fixedLabels(DEFAULT_FIXED).join(", ")}
        </p>
      </PopoverContent>
    </Popover>
  );
}

interface FixedRowProps {
  readonly aspect: Aspect;
  readonly scope: Selection["kind"];
  readonly isFixed: boolean;
  readonly isLocked: boolean;
  readonly onFixedChange: (aspect: Aspect, isFixed: boolean) => void;
}

function FixedRow({ aspect, scope, isFixed, isLocked, onFixedChange }: FixedRowProps) {
  const Icon = ICONS[aspect];
  const labelId = useId();
  const noteId = useId();
  return (
    <Switch
      checked={isFixed}
      onCheckedChange={(checked) => onFixedChange(aspect, checked)}
      disabled={isLocked}
      aria-labelledby={labelId}
      aria-describedby={noteId}
      className="flex min-h-13 w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-accent disabled:hover:bg-transparent"
    >
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span id={labelId} className="block text-variants-strong">
          {ASPECTS[aspect].label}
        </span>
        <span id={noteId} className="block text-variants-meta text-muted-foreground">
          {isLocked ? NEEDS_ROOM : ASPECTS[aspect].description(scope)}
        </span>
      </span>
    </Switch>
  );
}
