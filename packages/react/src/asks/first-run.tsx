import type { Keep } from "@variance/core/browser";
import { LayoutTemplate, type LucideIcon, Palette, Route, Type } from "lucide-react";
import { REFINEMENT_KEEP } from "../keep.js";
import type { Mode } from "../types.js";
import { Button } from "../ui/button.js";
import { Mark } from "../ui/mark.js";

/** A starting ask: its words, and the Keep and mode that fit them. */
export interface Suggestion {
  readonly text: string;
  readonly icon: LucideIcon;
  readonly keep: Keep;
  readonly mode: Mode;
}

const SUGGESTIONS: readonly Suggestion[] = [
  {
    text: "Give me a range of layouts",
    icon: LayoutTemplate,
    keep: REFINEMENT_KEEP["new-layouts"],
    mode: "screen",
  },
  { text: "Try new looks", icon: Palette, keep: REFINEMENT_KEEP["new-looks"], mode: "screen" },
  {
    text: "Rewrite the headline",
    icon: Type,
    keep: { layout: true, look: true, text: false, journey: true },
    mode: "screen",
  },
  { text: "New onboarding journeys", icon: Route, keep: REFINEMENT_KEEP["new-journeys"], mode: "flow" },
];

/** Before the first ask: what Variance does, and a few asks to start from. */
interface FirstRunProps {
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly onSuggest: (suggestion: Suggestion) => void;
}

export function FirstRun({ count, onSuggest }: FirstRunProps) {
  return (
    <div className="mt-auto flex flex-col gap-3">
      <span className="grid size-[34px] place-items-center rounded-[9px] border border-border shadow-xs">
        <Mark size={18} />
      </span>
      <p className="text-[13px] leading-normal text-muted-foreground">
        Ask for variants of any screen, part or flow. Your agent makes {count}, each on its own branch.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((suggestion) => {
          const Icon = suggestion.icon;
          return (
            <Button key={suggestion.text} variant="chip" size="sm" onClick={() => onSuggest(suggestion)}>
              <Icon aria-hidden className="size-[13px] text-muted-foreground" />
              {suggestion.text}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
