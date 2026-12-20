import { type Aspect, type Keep, leavesRoom, type Selection } from "@codual/variants-core/browser";
import { LayoutTemplate, Lightbulb, type LucideIcon, Palette, Route, Type } from "lucide-react";
import { useId } from "react";
import { ASPECT_ORDER, ASPECTS, fixedLabels } from "../fixed.js";
import type { Suggestion } from "../types.js";
import { PopoverContent } from "../ui/popover.js";
import { Switch } from "../ui/switch.js";

/** Why a row can't be locked: it's the last of Layout, Colors & type and Text left to change. */
export const NEEDS_ROOM = "Stays unlocked so there’s room to explore";

export interface LockSettingsProps {
  /** What every ask locks, unless a starter ask carries its own; or this ask's alone. */
  readonly fixed: Keep;
  /** Whether `fixed` is this ask's alone, as an edited round's, leaving what every ask locks as it is. */
  readonly isForThisAsk: boolean;
  /** The starter ask filled into the box, whose ask locks its own things instead; `null` when none is. */
  readonly preset: Suggestion | null;
  /** What is selected, which the descriptions name. */
  readonly scope: Selection["kind"];
  readonly onFixedChange: (aspect: Aspect, isFixed: boolean) => void;
}

const ICONS: Readonly<Record<Aspect, LucideIcon>> = {
  concept: Lightbulb,
  layout: LayoutTemplate,
  look: Palette,
  text: Type,
  journey: Route,
};

/** What every ask must leave alone, whatever is selected; Codual sets aside variants that change it. */
export function LockSettings({ fixed, isForThisAsk, preset, scope, onFixedChange }: LockSettingsProps) {
  const needsRoom = (aspect: Aspect) => !fixed[aspect] && !leavesRoom({ ...fixed, [aspect]: true });
  return (
    <PopoverContent
      aria-label="Locked"
      side="top"
      collisionPadding={8}
      className="max-h-(--radix-popover-content-available-height) w-80 overflow-y-auto p-2"
    >
      <h3 className="px-3 pt-2 text-variants-body font-semibold">
        {isForThisAsk ? "Locked for this ask" : "Locked on every Explore"}
      </h3>
      <p className="px-3 pb-2 text-variants-meta text-muted-foreground">Variants keep these the same.</p>
      {preset !== null && (
        <p className="mx-3 mb-2 border-t border-border pt-2 text-variants-meta">
          Except this ask: {preset.text} locks {lockedText(preset.fixed)}.
        </p>
      )}
      {ASPECT_ORDER.map((aspect) => (
        <LockRow
          key={aspect}
          aspect={aspect}
          scope={scope}
          isFixed={fixed[aspect]}
          needsRoom={needsRoom(aspect)}
          onFixedChange={onFixedChange}
        />
      ))}
    </PopoverContent>
  );
}

const lockedText = (fixed: Keep) => fixedLabels(fixed).join(", ") || "nothing";

interface LockRowProps {
  readonly aspect: Aspect;
  readonly scope: Selection["kind"];
  readonly isFixed: boolean;
  readonly needsRoom: boolean;
  readonly onFixedChange: (aspect: Aspect, isFixed: boolean) => void;
}

function LockRow({ aspect, scope, isFixed, needsRoom, onFixedChange }: LockRowProps) {
  const Icon = ICONS[aspect];
  const labelId = useId();
  const noteId = useId();
  return (
    <Switch
      checked={isFixed}
      onCheckedChange={(checked) => onFixedChange(aspect, checked)}
      disabled={needsRoom}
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
          {needsRoom ? NEEDS_ROOM : ASPECTS[aspect].description(scope)}
        </span>
      </span>
    </Switch>
  );
}
