export const DESIGN_FOLDER = "design";

// One letter, accent mark or digit, in any language.
const LETTER_OR_DIGIT = /^[\p{L}\p{M}\p{N}]$/u;

function splitIntoWords(name: string): string[] {
  const spaced = [...name.toLowerCase()].map((character) =>
    LETTER_OR_DIGIT.test(character) ? character : " ",
  );
  return spaced
    .join("")
    .split(" ")
    .filter((word) => word !== "");
}

/** Counts each letter once whatever its script, so none is cut in half. */
function shorten(text: string, limit: number): string {
  return [...text].slice(0, limit).join("");
}

/** Words are joined by one hyphen, so a cut leaves one at most. */
function dropEndHyphen(text: string): string {
  return text.endsWith("-") ? text.slice(0, -1) : text;
}

/** A design's name as the end of a branch name: "Warm glow, table!" is "warm-glow-table". */
export function slugify(name: string): string {
  const maxLength = 50;
  const slug = dropEndHyphen(shorten(splitIntoWords(name).join("-"), maxLength));
  // A name with no letter or digit, such as "★", still needs a branch.
  return slug === "" ? "untitled" : slug;
}

/** `design/warm-glow-table`, when no branch has that name yet. */
export function nameDesignBranch(name: string): string {
  return `${DESIGN_FOLDER}/${slugify(name)}`;
}
