import { COMPOSE_DEFAULT_DEVICE, DEFAULT_DEVICE, swiftCodeOnly, swiftNames } from "@codual/variants-render";
import type { AppFacts, FileChanges, ScreenSummary } from "@codual/variants-runner";
import type { CodePart } from "./placed-regions.js";
import type { PreviewJob } from "./previews.js";
import { changedFiles, fileAt, workingRevision } from "./repo.js";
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
  /** Changes over `commit` not committed yet, as a variant has them before it is accepted. */
  drafted?: FileChanges;
}

/** A variant's parts with their code, and the job that renders its screen, both read from its commit. */
export async function variantCode(code: VariantCode): Promise<{ parts: CodePart[]; job: PreviewJob }> {
  const { repo, screen, factsCommit, commit, drafted = new Map() } = code;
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
  if (isSwiftUI) {
    Object.assign(files, changedHelpers(changes, files));
    Object.assign(files, await carriedSwift({ repo, commit, files, drafted }));
  }
  const app = isSwiftUI ? { root: repo, revision: await workingRevision(repo) } : undefined;
  return {
    parts: facts.parts(screen.id).map(({ id, label, span }) => ({
      id,
      label,
      code: files[span.file]?.slice(span.start, span.end) ?? "",
    })),
    job: {
      screen: screen.id,
      platform: platformOf(screen),
      ...(app !== undefined && { app }),
      ...jobFor(screen, files),
    },
  };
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
