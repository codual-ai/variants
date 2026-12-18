import type { Aspect } from "@codual/variants-core/browser";
import { LayoutTemplate, type LucideIcon, Palette, Route, Type } from "lucide-react";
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

export interface StarterAsksProps {
  /** The open screen's name, such as "Paywall". */
  readonly screenName: string;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  /** Whether the ask box lets the person pick that count, so it's worth saying; a host may pick it itself. */
  readonly showsCount: boolean;
  readonly suggestions: readonly Suggestion[];
  readonly onSuggest: (suggestion: Suggestion) => void;
}

/** Asks to start from on your current screen, one to a row, or two in a wide panel. */
export function StarterAsks({ screenName, count, showsCount, suggestions, onSuggest }: StarterAsksProps) {
  return (
    <div data-variants-part="starters" className="@container flex flex-col gap-3">
      <p className="text-variants-body text-muted-foreground">
        <span data-variants-part="starters-title">What should we try on {screenName}?</span> Your coding agent
        makes {showsCount ? count : "a few"} different takes, and you pick the one you like.
      </p>
      <div className="grid gap-2 @min-[440px]:grid-cols-2">
        {suggestions.map((suggestion) => {
          const Icon = iconFor(suggestion);
          return (
            <Button
              key={suggestion.text}
              data-variants-part="starter"
              variant="outline"
              size="sm"
              className="h-auto items-start justify-start py-2 text-left whitespace-normal"
              onClick={() => onSuggest(suggestion)}
            >
              <Icon aria-hidden className="mt-0.5 text-muted-foreground" />
              {suggestion.text}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
