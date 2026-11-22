import type { Platform, Tree } from "@variance/core";
import type { ScreenPartFacts, ScreenSummary } from "@variance/runner";
import { API, type RegionRecord, type Snapshot, type SuggestionRecord } from "../api.js";
import type { ScreenState, WorkspaceState } from "./store.js";

/** The original screen's id in every variants tree. */
export const ROOT_ID = "original";
const ROOT_NAME = "Current";

const PLATFORMS: Readonly<Record<ScreenSummary["framework"], Platform>> = {
  swiftui: "ios",
  compose: "android",
  "react-native": "react-native",
};

export const platformOf = (screen: ScreenSummary): Platform => PLATFORMS[screen.framework];

/** The Selector's regions for a screen's parts. The renderer doesn't place parts on the screen yet, so none has a rect. */
export function regionsOf(parts: readonly ScreenPartFacts[]): RegionRecord[] {
  return parts.map(({ id, label }) => ({ id, label, rect: null }));
}

export interface SnapshotInput {
  project: { name: string; branch: string; agent: string };
  screens: readonly ScreenSummary[];
  state: WorkspaceState;
  screen: ScreenSummary;
  screenState: ScreenState;
  /** The open screen's tree with the variants of asks still being answered. */
  tree: Tree;
  /** Its variants Variance has turned a draft of down in an ask still being answered. */
  rejected: ReadonlySet<string>;
  suggestions: SuggestionRecord[];
  error: string | null;
}

/** What the page shows: the project, and the open screen's tree, asks and previews. */
export function snapshotOf(input: SnapshotInput): Snapshot {
  const { screen, screenState, state } = input;
  const platform = platformOf(screen);
  const details = Object.fromEntries(
    input.tree.variants.map((variant) => {
      const view = screenState.views[variant.id];
      const image = view?.image ?? null;
      const shown = {
        id: screen.id,
        image:
          image === null
            ? null
            : { kind: "real" as const, src: `${API.previews}${image.file}`, seconds: image.seconds },
        regions: view?.regions ?? [],
      };
      const name = variant.parent === null ? ROOT_NAME : (variant.label ?? variant.id);
      const isFixing = variant.status.state === "drafting" && input.rejected.has(variant.id);
      return [
        variant.id,
        {
          name,
          summary: variant.summary ?? "",
          isFixing,
          screens: { [platform]: [shown] },
          seconds: view?.seconds ?? null,
        },
      ];
    }),
  );
  return {
    project: {
      ...input.project,
      screens: input.screens.map((each) => ({
        kind: "screen",
        id: each.id,
        name: each.name,
        variants: (state.screens[each.id]?.tree.variants.length ?? 1) - 1,
      })),
    },
    screen: screen.id,
    tree: input.tree,
    details,
    asks: screenState.asks,
    used:
      screenState.used === null
        ? null
        : {
            variant: screenState.used,
            diffUrl: `${API.diff}?variant=${encodeURIComponent(screenState.used)}`,
          },
    suggestions: input.suggestions,
    error: input.error,
  };
}
