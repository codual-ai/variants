import type { Aspect } from "@codual/variants-core/browser";
import { LayoutTemplate, type LucideIcon, Palette, Route, Type } from "lucide-react";
import { variantCount } from "../ask-summary.js";
import type { Suggestion } from "../types.js";
import { Button } from "../ui/button.js";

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
  /** The open screen's name, such as "Paywall". */
  readonly screenName: string;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly suggestions: readonly Suggestion[];
  readonly onSuggest: (suggestion: Suggestion) => void;
}

/** Before the first ask: what to try on this screen, and a few asks to start from. */
export function FirstRun({ screenName, count, suggestions, onSuggest }: FirstRunProps) {
  return (
    <div className="flex flex-col gap-3 px-1 pt-5">
      <h2 className="text-base font-semibold text-balance">What should we try on {screenName}?</h2>
      <p className="-mt-1 text-sm leading-normal text-muted-foreground">
        Your coding agent makes {variantCount(count)}, each on its own branch.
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
