import { createTree, DEFAULT_FIXED, type Tree, type Variant } from "@codual/variants-core";
import type { AppFacts, ScreenSummary } from "@codual/variants-runner";
import { listedRegions } from "./placed-regions.js";
import { headCommit } from "./repo.js";
import { platformOf, ROOT_ID } from "./snapshot.js";
import type { ScreenState, VariantView, WorkspaceState } from "./store.js";

const USABLE: ReadonlySet<Variant["status"]["state"]> = new Set(["accepted", "built"]);

interface OpenScreen {
  facts: AppFacts;
  repo: string;
  state: WorkspaceState;
  screen: ScreenSummary;
  /** The branch the user is on, which the tree's original is named by. */
  branch: string;
}

export const emptyView = (): VariantView => ({
  image: null,
  regions: [],
  seconds: null,
  previewFailed: false,
  previewReason: null,
});

/**
 * Makes `screen` the open one, starting its tree the first time, with the original's parts for the Selector. The
 * screen is opened only once its state exists, so nothing reads a screen that's half open.
 */
export async function openScreen({ facts, repo, state, screen, branch }: OpenScreen) {
  if (state.screens[screen.id] === undefined) {
    state.screens[screen.id] = await freshScreen(facts, repo, screen, branch);
  }
  state.screen = screen.id;
}

/** A screen's state before any ask: a tree holding only the original, at the commit the branch is on. */
export async function freshScreen(
  facts: AppFacts,
  repo: string,
  screen: ScreenSummary,
  branch: string,
): Promise<ScreenState> {
  const tree = createTree({
    id: ROOT_ID,
    branch,
    platforms: [platformOf(screen)],
    status: { state: "built" },
  });
  const original = { ...emptyView(), regions: listedRegions(facts.parts(screen.id)) };
  const rootCommit = await headCommit(repo);
  return {
    rootCommit,
    tree,
    asks: [],
    views: { [ROOT_ID]: original },
    used: null,
    fixed: DEFAULT_FIXED,
    names: {},
  };
}

/** Whether new variants can grow from `variant`: the original, or one that passed its checks. */
export const canGrowFrom = (variant: Variant) => variant.parent === null || USABLE.has(variant.status.state);

/** The variant `id`, which must have passed its checks to be used or grown from. */
export function usable(tree: Tree, id: string): Variant {
  const variant = tree.variants.find((each) => each.id === id);
  if (variant === undefined || variant.parent === null || !USABLE.has(variant.status.state)) {
    throw new Error("That variant isn't ready yet.");
  }
  return variant;
}
