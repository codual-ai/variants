import path from "node:path";
import { SCREEN_KINDS } from "./patterns-data.js";
import type { ConceptSource } from "./run-schema.js";

/**
 * Codual's own pattern library: the common patterns for each selected screen's kind, found by whole words (or
 * their plurals) in the screen's name and file name, and none for other screens.
 */
export const patternLibrary: ConceptSource = {
  async examplesFor({ name, file }) {
    let text = wordsOf(`${name} ${path.parse(file).name}`);
    return SCREEN_KINDS.flatMap(({ words, patterns }) => {
      const before = text;
      for (const word of words)
        text = text.replace(new RegExp(`\\b${word.replaceAll(" ", "s? ")}s?\\b`, "g"), " ");
      return text === before ? [] : patterns;
    });
  },
};

/** `PaywallScreen paywall-screen` as `paywall screen paywall screen`. */
const wordsOf = (text: string) =>
  text
    .split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|[^A-Za-z0-9]+/)
    .join(" ")
    .toLowerCase();
