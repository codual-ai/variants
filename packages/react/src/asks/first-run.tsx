import type { Keep } from "@variance/core/browser";
import { LayoutTemplate, type LucideIcon, Palette, Route, Type } from "lucide-react";
import { QUICK_ASKS } from "../fixed.js";
import type { Mode } from "../types.js";
import { Button } from "../ui/button.js";
import { Mark } from "../ui/mark.js";

/** A starting ask: its words, and what stays fixed and the mode that fit them. */
export interface Suggestion {
  readonly text: string;
  readonly icon: LucideIcon;
  readonly fixed: Keep;
  readonly mode: Mode;
}

const SUGGESTIONS: readonly Suggestion[] = [
  {
    text: "Give me a range of layouts",
    icon: LayoutTemplate,
    fixed: QUICK_ASKS["new-layouts"].fixed,
    mode: "screen",
  },
  { text: "Try new looks", icon: Palette, fixed: QUICK_ASKS["new-looks"].fixed, mode: "screen" },
  {
    text: "Rewrite the headline",
    icon: Type,
    fixed: { layout: true, look: true, text: false, journey: true },
    mode: "screen",
  },
  { text: "New onboarding journeys", icon: Route, fixed: QUICK_ASKS["new-journeys"].fixed, mode: "flow" },
];

interface FirstRunProps {
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly onSuggest: (suggestion: Suggestion) => void;
}

/** Before the first ask: what Variance does, and a few asks to start from. */
export function FirstRun({ count, onSuggest }: FirstRunProps) {
  return (
    <div className="mt-auto flex flex-col gap-3">
      <span className="grid size-9 place-items-center rounded-lg border border-border bg-background">
        <Mark size={18} />
      </span>
      <p className="text-sm leading-normal text-muted-foreground">
        Ask for variants of any screen, part or flow. Your agent makes {count}, each on its own branch.
      </p>
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => {
          const Icon = suggestion.icon;
          return (
            <Button key={suggestion.text} variant="outline" size="sm" onClick={() => onSuggest(suggestion)}>
              <Icon aria-hidden className="text-muted-foreground" />
              {suggestion.text}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
