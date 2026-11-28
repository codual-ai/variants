import path from "node:path";
import type { ConceptSource } from "./run-schema.js";

/** Common patterns for a kind of screen, found by whole words (or their plurals) in the screen's name or file name. */
interface Patterns {
  words: readonly string[];
  examples: readonly string[];
}

const LIBRARY: readonly Patterns[] = [
  {
    words: ["paywall", "subscription", "premium", "upgrade", "pricing"],
    examples: [
      "Plan comparison. When: several billing periods or tiers, and the longer one should win. Structure: a " +
        "headline naming the outcome; 2 or 3 large plan cards, the recommended one selected with one badge " +
        '("Save 33%"); each shows the price paid and per month; one button repeating the choice and price; renewal ' +
        "terms and a quiet Restore below. Pitfalls: more than 3 plans; hiding the real price behind the monthly one; " +
        "a button label that ignores the selection.",
      "Trial timeline. When: a subscription starts with a free trial. Structure: a headline about the outcome; a " +
        "vertical timeline (today: full access, a reminder before it ends, the first charge with its amount); the " +
        "price after the trial near the button; one Start button with the cancellation terms below. Pitfalls: " +
        "hiding the price; promising a reminder the app doesn't send.",
    ],
  },
  {
    words: ["onboarding", "welcome", "intro", "setup", "permission"],
    examples: [
      "Progress steps. When: setup needs 3 to 6 quick answers. Structure: a progress bar and a back button on top; " +
        "one question per screen in plain words; large answer cards that move on when tapped; Continue only for " +
        "typed or multiple answers; Skip on optional steps. Pitfalls: more than 6 steps; hiding the step count; " +
        "asking for an account before showing any value.",
      "Permission priming. When: before asking for notifications, location, camera or contacts. Structure: an " +
        "image of the benefit; a headline naming what the user gets; 2 or 3 short reasons; one button that opens " +
        "the system prompt; a real Not now button. Pitfalls: asking on first launch; fake system dialogs.",
    ],
  },
  {
    words: ["setting", "preference"],
    examples: [
      "Grouped settings. When: more than a handful of options, changed quickly. Structure: the account first; a " +
        "few named groups, the most changed first; each row an icon, a label, its current value and a chevron or " +
        "a toggle; help and legal near the end; Sign out and Delete account last, apart, in the destructive color. " +
        "Pitfalls: a flat list of 20 rows; values hidden behind a tap.",
    ],
  },
  {
    words: ["feed", "home", "timeline", "discover"],
    examples: [
      "Content cards. When: a home screen mixing kinds of content that people skim. Structure: a compact header; " +
        "cards in one order (who and when, media or headline, one line of context, actions); one main action per " +
        "card and an overflow menu; even spacing and one media ratio. Pitfalls: cards of wildly different layouts; " +
        "5 equally loud buttons per card.",
    ],
  },
  {
    words: ["profile"],
    examples: [
      "Stats header. When: a person's profile in a social or progress app. Structure: avatar, name and a one-line " +
        "bio; 3 stats in a row, each a number over a label, tappable; one main action (Follow, Edit profile); tabs " +
        "for kinds of content; the content below. Pitfalls: more than 4 stats; several equally loud buttons.",
    ],
  },
  {
    words: ["empty", "favorite"],
    examples: [
      "First action. When: a list that starts empty, or a search with no results. Structure: a simple image " +
        "hinting at the content; a one-line title saying what goes here; one sentence on why; one button that " +
        "adds the first item; the screen's usual navigation still there. Pitfalls: several competing buttons; " +
        "showing it while data is still loading.",
    ],
  },
  {
    words: ["search"],
    examples: [
      "Recent and suggested. When: people search for the same things again. Structure: the search field focused " +
        "on top; recent searches as removable rows with Clear all; popular categories as chips; suggestions " +
        "replace both while typing; no results says so and offers to broaden. Pitfalls: a blank screen before " +
        "typing; suggestions that jump while the user taps.",
    ],
  },
  {
    words: ["checkout", "cart", "order", "payment"],
    examples: [
      "Order summary. When: a purchase with saved details that people mostly confirm. Structure: compact items; " +
        "delivery and payment as one tappable row each, showing the current choice; subtotal, fees and a bold " +
        "total; one pay button with the total in its label, pinned to the bottom. Pitfalls: fees that appear only " +
        "at the end; re-entering saved details.",
    ],
  },
];

/** Codual's own pattern library: the common patterns for each selected screen's kind, none for other screens. */
export const patternLibrary: ConceptSource = {
  async examplesFor({ name, file }) {
    const words = wordsOf(`${name} ${path.parse(file).name}`);
    return LIBRARY.filter((kind) =>
      kind.words.some((word) => words.has(word) || words.has(`${word}s`)),
    ).flatMap(({ examples }) => examples);
  },
};

/** `PaywallScreen paywall-screen` as `paywall` and `screen`. */
const wordsOf = (text: string) =>
  new Set(text.split(/(?<=[a-z0-9])(?=[A-Z])|[^A-Za-z0-9]+/).map((word) => word.toLowerCase()));
