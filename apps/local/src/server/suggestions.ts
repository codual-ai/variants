import type { Keep } from "@codual/variants-core";
import type { ScreenFacts } from "@codual/variants-fingerprint";
import type { AppFacts, ScreenSummary } from "@codual/variants-runner";
import type { SuggestionRecord } from "../api.js";

const MAX_SUGGESTIONS = 4;
const LIST_KINDS: ReadonlySet<string> = new Set(["list", "lazy-list"]);
const PRICE = /[$€£¥₹]\s?\d|\d\s?[$€£¥₹]|\/\s?(month|mo|year|yr|week)\b/i;
const PLAN_WORDS: ReadonlySet<string> = new Set([
  "paywall",
  "pricing",
  "plan",
  "plans",
  "subscription",
  "upgrade",
]);
const NAME_WORD = /[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g;

const NEW_LAYOUTS: Keep = { concept: false, layout: false, look: true, text: true, journey: true };
const NEW_LOOKS: Keep = { concept: false, layout: true, look: false, text: true, journey: true };
const NEW_TEXT: Keep = { concept: false, layout: true, look: true, text: false, journey: true };
const NEW_JOURNEYS: Keep = { concept: false, layout: true, look: true, text: false, journey: false };
const STAND_OUT: Keep = { concept: false, layout: false, look: false, text: true, journey: true };

const screenAsk = (text: string, fixed: Keep): SuggestionRecord => ({ text, fixed, mode: "screen" });

// Offered after the screen's own suggestions, and in their place when its code suggests none.
const FALLBACKS: readonly SuggestionRecord[] = [
  screenAsk("Try different layouts", NEW_LAYOUTS),
  screenAsk("Try new colors & type", NEW_LOOKS),
  screenAsk("Rewrite the headline", NEW_TEXT),
  { text: "Try new onboarding journeys", fixed: NEW_JOURNEYS, mode: "flow" },
];

/** What the screen's name and facts say it holds, for suggesting asks; facts are absent when the code can't be read. */
export interface SuggestionInput {
  name: string;
  facts: ScreenFacts | undefined;
}

/** Up to 4 asks to start from on a screen, from what its code shows first, then the general ones. */
export function suggestionsFor({ name, facts }: SuggestionInput): SuggestionRecord[] {
  const strings = facts?.strings.map((use) => use.text) ?? [];
  const nameWords = (name.match(NAME_WORD) ?? []).map((word) => word.toLowerCase());
  const derived = [
    strings.length > 0 && screenAsk("Rewrite the headline", NEW_TEXT),
    facts !== undefined && hasList(facts.layout) && screenAsk("Try a grid instead of a list", NEW_LAYOUTS),
    (strings.some((text) => PRICE.test(text)) || nameWords.some((word) => PLAN_WORDS.has(word))) &&
      screenAsk("Make the yearly plan stand out", STAND_OUT),
    facts !== undefined &&
      facts.journey.actions.length > 0 && {
        text: "Try a shorter journey",
        fixed: NEW_JOURNEYS,
        mode: "flow" as const,
      },
  ].filter((suggestion) => suggestion !== false);
  const unique = new Map([...derived, ...FALLBACKS].map((suggestion) => [suggestion.text, suggestion]));
  return [...unique.values()].slice(0, MAX_SUGGESTIONS);
}

function hasList(node: ScreenFacts["layout"]): boolean {
  return LIST_KINDS.has(node.kind) || node.children.some(hasList);
}

/** The suggestions for one of the app's screens; one whose code Designlane can't read whole gets the general ones. */
export function screenSuggestions(app: AppFacts, screen: ScreenSummary): SuggestionRecord[] {
  let facts: ScreenFacts | undefined;
  try {
    facts = app.screenFacts({ kind: "screen", screen: screen.id });
  } catch {
    facts = undefined;
  }
  return suggestionsFor({ name: screen.name, facts });
}
