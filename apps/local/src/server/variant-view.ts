import { COMPOSE_DEFAULT_DEVICE, DEFAULT_DEVICE, swiftCodeOnly, swiftNames } from "@codual/variants-render";
import type { AppFacts, FileChanges, ScreenSummary } from "@codual/variants-runner";
import type { CodePart } from "./placed-regions.js";
import type { PreviewJob } from "./previews.js";
import { changedFiles, fileAt, workingFile } from "./repo.js";
import { platformOf } from "./snapshot.js";
import { carriedSwift } from "./swift-sources.js";

/** The React Native module the renderer starts from: it imports the screen's file and hands on its component. */
const ENTRY = "variants-screen.tsx";
const EXTENSION = /\.[jt]sx?$/;

export interface VariantCode {
  repo: string;
  /** The user's project as Codual read it. */
  facts: AppFacts;
  screen: ScreenSummary;
  /** The commit `facts` were read at; any other commit's view is read as the changes since. */
  factsCommit: string;
  /** The variant's commit, or the tree's own commit for the original. */
  commit: string;
  /** The commit the screen's designs grow from: what a design has otherwise, it changed. */
  rootCommit: string;
  /** What the app's files are now, for a screen drawn inside the app. */
  appRevision: string | null;
  /** Changes over `commit` not committed yet, as a variant has them before it is accepted. */
  drafted?: FileChanges;
}

/**
 * A variant's parts with their code, read from its commit, and the job that renders its screen. A SwiftUI screen is
 * drawn inside the app as it is now, so only what the variant changed is taken from its commit.
 */
export async function variantCode(code: VariantCode): Promise<{ parts: CodePart[]; job: PreviewJob }> {
  const { repo, screen, factsCommit, commit, appRevision, drafted = new Map() } = code;
  const changes = new Map<string, string | null>();
  for (const rel of await changedFiles(repo, factsCommit, commit))
    changes.set(rel, (await fileAt(repo, commit, rel)) ?? null);
  for (const [rel, text] of drafted) changes.set(rel, text);
  const facts = changes.size === 0 ? code.facts : await code.facts.withChanges(changes);
  const files: Record<string, string> = {};
  for (const { file } of facts.filesFor({ kind: "screen", screen: screen.id })) {
    const text = drafted.has(file) ? (drafted.get(file) ?? undefined) : await fileAt(repo, commit, file);
    if (text !== undefined) files[file] = text;
  }
  const isSwiftUI = screen.framework === "swiftui";
  const drawn = isSwiftUI ? await swiftFiles(code, files, changes) : files;
  return {
    parts: facts.parts(screen.id).map(({ id, label, span }) => ({
      id,
      label,
      code: files[span.file]?.slice(span.start, span.end) ?? "",
    })),
    job: {
      screen: screen.id,
      platform: platformOf(screen),
      ...(appRevision !== null && { app: { root: repo, revision: appRevision } }),
      ...jobFor(screen, drawn),
    },
  };
}

/** The Swift files a screen is drawn from: its own, the changed ones they use, and the app's that those need. */
async function swiftFiles(
  { repo, commit, rootCommit, drafted = new Map() }: VariantCode,
  screenFiles: Readonly<Record<string, string>>,
  changes: ReadonlyMap<string, string | null>,
): Promise<Record<string, string>> {
  const changed = new Set([...(await changedFiles(repo, rootCommit, commit)), ...drafted.keys()]);
  // The user's edits come first, as they can make the screen need other files.
  const current = await inAppNow(repo, screenFiles, changed);
  const files = { ...current, ...changedHelpers(changes, current) };
  return inAppNow(repo, { ...files, ...(await carriedSwift({ repo, commit, files, drafted })) }, changed);
}

/**
 * The files as the app has them now, uncommitted edits included, except those the design `changed`. An older copy would
 * look like the design's own change, and everything using it would be compiled again.
 */
async function inAppNow(
  repo: string,
  files: Readonly<Record<string, string>>,
  changed: ReadonlySet<string>,
): Promise<Record<string, string>> {
  const now = await Promise.all(
    Object.entries(files).map(async ([rel, text]) => {
      const current = changed.has(rel) ? text : await workingFile(repo, rel);
      // A file the user has deleted since stays as it was, for a screen that still needs it.
      return [rel, current ?? text] as const;
    }),
  );
  return Object.fromEntries(now);
}

/**
 * The changed Swift files that declare or extend something `files` use, or that another of these files uses: the app
 * wasn't built with them.
 */
function changedHelpers(
  changes: ReadonlyMap<string, string | null>,
  files: Readonly<Record<string, string>>,
): Record<string, string> {
  const wordsIn = (text: string) => swiftCodeOnly(text).match(/\w+/g) ?? [];
  const used = new Set(Object.values(files).flatMap(wordsIn));
  const helpers = new Map<string, string>();
  let found: [string, string][];
  do {
    found = [...changes].flatMap(([rel, text]): [string, string][] => {
      if (text === null || !rel.endsWith(".swift") || helpers.has(rel)) return [];
      return swiftNames(swiftCodeOnly(text)).some((name) => used.has(name)) ? [[rel, text]] : [];
    });
    for (const [rel, text] of found) {
      helpers.set(rel, text);
      for (const word of wordsIn(text)) used.add(word);
    }
  } while (found.length > 0);
  return Object.fromEntries(helpers);
}

/** What a screen's renderer needs: SwiftUI's view by name, Compose's `@Preview` (the default), or RN's entry. */
function jobFor(
  screen: ScreenSummary,
  files: Record<string, string>,
): Pick<PreviewJob, "entry" | "component" | "files" | "device"> {
  switch (screen.framework) {
    case "swiftui":
      return { entry: screen.file, component: screen.name, files, device: DEFAULT_DEVICE };
    case "compose":
      return { entry: screen.file, component: "default", files, device: COMPOSE_DEFAULT_DEVICE };
    case "react-native":
      return {
        entry: ENTRY,
        component: "default",
        files: { ...files, [ENTRY]: entryFor(screen) },
        device: DEFAULT_DEVICE,
      };
  }
}

/**
 * The entry module for a screen: its component by the name Designlane read it under, or the file's default export
 * when that name isn't exported (`export default function Paywall`, `export default memo(Paywall)`).
 */
export function entryFor(screen: ScreenSummary): string {
  const module = `./${screen.file.replace(EXTENSION, "")}`;
  return [
    `import * as screen from ${JSON.stringify(module)};`,
    `export default screen[${JSON.stringify(screen.name)}] ?? screen.default;`,
    "",
  ].join("\n");
}
