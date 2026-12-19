import type { AppScreen, VariantsSnapshot } from "./types.js";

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
 * Each screen's name as a list shows it, by id: the host's when it gives one, else a readable form of its code's name.
 * A readable name that reads the same as another screen's gives way to the code's, to tell them apart: "PDFReaderView"
 * and "ReaderView" would both read "Reader".
 */
export function readableScreenNames(
  screens: readonly Pick<AppScreen, "id" | "name" | "givenName">[],
): ReadonlyMap<string, string> {
  const named = screens.map((screen) => ({
    ...screen,
    shown: screen.givenName ?? readableScreenName(screen.name),
  }));
  const counts = new Map<string, number>();
  for (const { shown } of named) counts.set(shown, (counts.get(shown) ?? 0) + 1);
  return new Map(
    named.map(({ id, name, givenName, shown }) => [
      id,
      givenName !== undefined || counts.get(shown) === 1 ? shown : name,
    ]),
  );
}

/** What a host calls the screen with this id; undefined for one it has no name for. */
export type NameOfScreen = (screenId: string) => string | undefined;

/** The snapshot with its screens under the host's names. */
export function withGivenNames(snapshot: VariantsSnapshot, nameOfScreen: NameOfScreen): VariantsSnapshot {
  const screens = snapshot.project.screens.map((screen) => {
    const givenName = nameOfScreen(screen.id);
    return givenName === undefined ? screen : { ...screen, givenName };
  });
  return { ...snapshot, project: { ...snapshot.project, screens } };
}
