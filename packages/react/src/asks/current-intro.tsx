import type { Aspect } from "@codual/variants-core/browser";
import { LayoutTemplate, type LucideIcon, Palette, Route, Type } from "lucide-react";
import { variantCount } from "../ask-summary.js";
import type { Suggestion } from "../types.js";
import { Button } from "../ui/button.js";
import { ContinueButton } from "./variant-actions.js";

// A suggestion's icon shows the aspect it frees, the journey first since it frees the text with it.
const ICONS: readonly (readonly [Aspect, LucideIcon])[] = [
  ["journey", Route],
  ["layout", LayoutTemplate],
  ["look", Palette],
  ["text", Type],
];

const iconFor = (suggestion: Suggestion) =>
  ICONS.find(([aspect]) => !suggestion.fixed[aspect])?.[1] ?? LayoutTemplate;

interface CurrentIntroProps {
  /** The open screen's name, such as "Paywall". */
  readonly screenName: string;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  readonly suggestions: readonly Suggestion[];
  readonly onSuggest: (suggestion: Suggestion) => void;
  /** The variant asks grow from, and how to continue from your current screen again; `null` while it's the base. */
  readonly continuing: { readonly baseName: string; readonly onContinue: () => void } | null;
}

/**
 * The details of your current screen: what it is, what to try on it, and a few asks to start from. While asks grow
 * from a variant instead, it says so, with Continue to start from your current screen again.
 */
export function CurrentIntro({ screenName, count, suggestions, onSuggest, continuing }: CurrentIntroProps) {
  if (continuing !== null) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-variants-title text-balance">Your current screen</h2>
        <ContinueButton isReady onContinue={continuing.onContinue} />
        <p className="text-variants-body text-muted-foreground">
          Asks explore from {continuing.baseName}. Continue to explore from your current screen instead.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-variants-title text-balance">Your current screen</h2>
      <p className="-mt-1 text-variants-body text-muted-foreground">
        What should we try on {screenName}? Your coding agent makes {variantCount(count)}, each on its own
        branch.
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
