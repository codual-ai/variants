/** A name in code: letters and digits only, as a class or file is named. */
const CODE_NAME = /^[A-Za-z0-9]+$/;
/** What a screen's code is usually named after, at the end: "SurveyView", "SettingsScreen", "ArticleViewController". */
const CODE_ENDING = /(ViewController|Controller|Screen|View|Page|Fragment|Activity)$/;
/** A class prefix of capitals before the name itself, as in "WMFSurveyView". */
const CLASS_PREFIX = /^[A-Z]{2,}(?=[A-Z][a-z])/;
/** Where one word of a camel-cased name ends and the next starts. */
const WORD_BREAK = /(?<=[a-z0-9])(?=[A-Z])/;

/**
 * A screen's name as a person would say it: "WMFSurveyView" reads "Survey" and "HabitListScreen" reads "Habit list".
 * A name that isn't a code name, such as one with spaces, stays as it is.
 */
export function readableScreenName(name: string): string {
  if (!CODE_NAME.test(name)) return name;
  const words = name.replace(CLASS_PREFIX, "").replace(CODE_ENDING, "").split(WORD_BREAK).filter(Boolean);
  if (words.length === 0) return name;
  return words.map((word, index) => (index === 0 ? word : word.toLowerCase())).join(" ");
}

/**
 * Each screen's name as a list shows it, by id: readable, except where two would read the same, as "PDFReaderView" and
 * "ReaderView" both read "Reader", which keep their code names to tell them apart.
 */
export function readableScreenNames(
  screens: readonly { readonly id: string; readonly name: string }[],
): ReadonlyMap<string, string> {
  const readable = screens.map(
    (screen) => [screen.id, readableScreenName(screen.name), screen.name] as const,
  );
  const counts = new Map<string, number>();
  for (const [, name] of readable) counts.set(name, (counts.get(name) ?? 0) + 1);
  return new Map(readable.map(([id, name, codeName]) => [id, counts.get(name) === 1 ? name : codeName]));
}
