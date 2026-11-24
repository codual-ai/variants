import { randomBytes } from "node:crypto";
import { mkdir, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { addChild, resolveInside, type Selection, type Tree, type Variant } from "@variance/core";
import type { CodeSpan, ScreenFacts } from "@variance/fingerprint";
import { branchOf, type DraftState, draftState, removeDrafts, worktreeFolder } from "./drafts.js";
import { type AppFacts, partSpan } from "./facts.js";
import { VARIANT_NUMBERS } from "./plan.js";
import { runsFolderFor, writeRunRecord } from "./run-folders.js";
import { type RunOptions, type RunRequest, runRequestSchema } from "./run-schema.js";
import { addWorktree, resolveCommit } from "./worktrees.js";

const RUN_ID_BYTES = 4;

/** What a run starts with: its folder, a draft per variant, the base's facts, and the tree with the drafts in it. */
export interface RunSetup {
  id: string;
  dir: string;
  request: RunRequest;
  drafts: readonly DraftState[];
  app: AppFacts;
  base: ScreenFacts;
  part: CodeSpan | undefined;
  tree: Tree;
  /** The variant the run starts from. */
  parent: Variant;
  /** Reference examples for the selected screens, from the run's `ConceptSource`. */
  examples: readonly string[];
}

/**
 * Creates the run's folder outside the repository, one branch and worktree per variant from the base commit, and
 * reads the base's facts; on any failure it removes what it made.
 */
export async function setUpRun(input: RunRequest, options: RunOptions): Promise<RunSetup> {
  const request = runRequestSchema.parse(input);
  const repo = await realpath(request.repo);
  const baseCommit = await resolveCommit(repo, request.baseCommit);
  const workDir = request.workDir ?? runsFolderFor(repo);
  await mkdir(workDir, { recursive: true });
  const realWorkDir = await realpath(workDir);
  if (!path.relative(repo, realWorkDir).startsWith("..")) {
    throw new Error("Keep the work folder outside the repository, so variant worktrees don't show up in it.");
  }
  const id = randomBytes(RUN_ID_BYTES).toString("hex");
  const dir = resolveInside(realWorkDir, id);
  await mkdir(dir);
  const drafts: DraftState[] = [];
  try {
    await writeRunRecord(realWorkDir, id, { repo, baseCommit });
    for (const number of VARIANT_NUMBERS.slice(0, request.count)) {
      const folder = resolveInside(dir, worktreeFolder(number));
      drafts.push(draftState(id, number, await addWorktree(repo, folder, branchOf(id, number), baseCommit)));
    }
    // Every worktree starts at the base commit, so any of them reads as the base before the agent writes.
    const app = await options.facts.readApp(resolveInside(dir, worktreeFolder(1)));
    const part = partSpan(app, request.selection);
    // A part saved before Designlane renamed it is no longer in the screen, so the ask covers the whole screen.
    const { selection } = request;
    const asked = selection.kind === "part" && part === undefined ? wholeScreen(selection.screen) : selection;
    const tree = drafts.reduce(
      (grown, draft) =>
        addChild(grown, options.parent, {
          id: draft.id,
          branch: draft.branch,
          platforms: [request.platform],
          status: { state: "drafting" },
        }),
      options.tree,
    );
    const parent = tree.variants.find((variant) => variant.id === options.parent);
    if (parent === undefined) throw new Error(`The run's parent ${options.parent} isn't in the tree.`);
    const base = app.screenFacts(asked);
    const examples = await examplesFor(app, asked, options);
    return {
      id,
      dir,
      request: { ...request, repo, baseCommit, workDir: realWorkDir, selection: asked },
      drafts,
      app,
      base,
      part,
      tree,
      parent,
      examples,
    };
  } catch (error) {
    await removeDrafts(repo, drafts);
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function examplesFor(app: AppFacts, selection: Selection, { concepts }: RunOptions) {
  if (concepts === undefined) return [];
  const ids = selection.kind === "flow" ? selection.screens : [selection.screen];
  const screens = app.screens().filter((screen) => ids.includes(screen.id));
  return (await Promise.all(screens.map((screen) => concepts.examplesFor(screen)))).flat();
}

const wholeScreen = (screen: string) => ({ kind: "screen", screen }) as const;
