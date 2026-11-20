import type { Aspect, Keep, Selection } from "@variance/core/browser";
import { ASPECT_LABELS, freeAspects } from "./keep.js";

/** What an ask changes: the whole screen, the whole flow, or one part of a screen. */
export type AskSubject =
  | { readonly kind: "screen" }
  | { readonly kind: "flow" }
  | { readonly kind: "part"; readonly label: string };

/** "blocked" when a whole screen or flow is asked about but Keep holds every aspect. */
export type AskSummary = { readonly kind: "blocked" } | { readonly kind: "ready"; readonly changing: string };

const ASK_TOPICS: Readonly<Record<Aspect, string>> = {
  layout: "layouts",
  look: "looks",
  text: "text options",
  journey: "journeys",
};

export function scopeLabel(subject: AskSubject): string {
  if (subject.kind === "part") return subject.label;
  return subject.kind === "flow" ? "Whole flow" : "Whole screen";
}

export function summarizeAsk(subject: AskSubject, keep: Keep): AskSummary {
  if (subject.kind === "part") return { kind: "ready", changing: subject.label };
  const free = freeAspects(keep).map((aspect) => ASPECT_LABELS[aspect]);
  if (free.length === 0) return { kind: "blocked" };
  return { kind: "ready", changing: free.join(", ") };
}

/** The ask sent when the box is left empty, such as "Give me a range of layouts". */
export function suggestedAsk(subject: AskSubject, keep: Keep): string {
  if (subject.kind === "part") return `Give me a range of ${subject.label.toLowerCase()}`;
  const free = freeAspects(keep);
  const prefersJourneys = subject.kind === "flow" && free.includes("journey");
  const topic = ASK_TOPICS[prefersJourneys ? "journey" : (free[0] ?? "layout")];
  return `Give me a range of ${topic}`;
}

const RECEIPT_WORDS: readonly (readonly [Aspect, string])[] = [
  ["text", "text"],
  ["layout", "layout"],
  ["look", "colors"],
  ["journey", "journey"],
];

/** The plain-words promise for a finished ask, such as "Your text, colors and journey are unchanged". */
export function keepReceipt(selection: Selection, keep: Keep): string | null {
  if (selection.kind === "part") return "The rest of the screen is unchanged";
  const words = RECEIPT_WORDS.filter(([aspect]) => keep[aspect]).map(([, word]) => word);
  if (words.length === 0) return null;
  const list = words.length === 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return `Your ${list} ${words.length === 1 ? "is" : "are"} unchanged`;
}
