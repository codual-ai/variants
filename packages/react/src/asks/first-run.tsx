import type { Aspect } from "@codual/variants-core/browser";
import { LayoutTemplate, type LucideIcon, Palette, Route, Type } from "lucide-react";
import type { Suggestion } from "../types.js";
import { Button } from "../ui/button.js";
import { Mark } from "../ui/mark.js";

// A suggestion's icon shows the aspect it frees, the journey first since it frees the text with it.
const ICONS: readonly (readonly [Aspect, LucideIcon])[] = [
  ["journey", Route],
  ["layout", LayoutTemplate],
  ["look", Palette],
  ["text", Type],
];

const iconFor = (suggestion: Suggestion) =>
  ICONS.find(([aspect]) => !suggestion.fixed[aspect])?.[1] ?? LayoutTemplate;

interface FirstRunProps {
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly suggestions: readonly Suggestion[];
  readonly onSuggest: (suggestion: Suggestion) => void;
}

/** Before the first ask: what Codual does, and a few asks to start from. */
export function FirstRun({ count, suggestions, onSuggest }: FirstRunProps) {
  return (
    <div className="mt-auto flex flex-col gap-3">
      <span className="grid size-9 place-items-center rounded-lg border border-border bg-background">
        <Mark size={18} />
      </span>
      <p className="text-sm leading-normal text-muted-foreground">
        Ask for variants of any screen, section or flow. Your coding agent makes{" "}
        {count === 1 ? "1, on its own branch." : `${count}, each on its own branch.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((suggestion) => {
          const Icon = iconFor(suggestion);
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
