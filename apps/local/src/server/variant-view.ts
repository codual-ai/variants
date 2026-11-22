import type { AppFacts, ScreenSummary } from "@variance/runner";
import type { PreviewJob } from "./previews.js";
import { changedFiles, fileAt } from "./repo.js";
import { regionsOf } from "./snapshot.js";
import type { VariantView } from "./store.js";

/** The module the renderer starts from: it imports the screen's file and hands on the screen's component. */
const ENTRY = "variance-screen.tsx";
const EXTENSION = /\.[jt]sx?$/;

export interface VariantCode {
  repo: string;
  /** The user's project as Variance read it. */
  facts: AppFacts;
  screen: ScreenSummary;
  /** The commit `facts` were read at; any other commit's view is read as the changes since. */
  factsCommit: string;
  /** The variant's commit, or the tree's own commit for the original. */
  commit: string;
}

/** A variant's parts and the job that renders its screen, both read from its commit. */
export async function variantCode(
  code: VariantCode,
): Promise<{ regions: VariantView["regions"]; job: PreviewJob }> {
  const { repo, screen, factsCommit, commit } = code;
  const changes = new Map<string, string | null>();
  for (const rel of await changedFiles(repo, factsCommit, commit))
    changes.set(rel, (await fileAt(repo, commit, rel)) ?? null);
  const facts = changes.size === 0 ? code.facts : await code.facts.withChanges(changes);
  const files: Record<string, string> = {};
  for (const { file } of facts.filesFor({ kind: "screen", screen: screen.id })) {
    const text = await fileAt(repo, commit, file);
    if (text !== undefined) files[file] = text;
  }
  return {
    regions: regionsOf(facts.parts(screen.id)),
    job: {
      screen: screen.id,
      commit,
      entry: ENTRY,
      component: "default",
      files: { ...files, [ENTRY]: entryFor(screen) },
    },
  };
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
