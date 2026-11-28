import type { Platform, Tree, Variant } from "@codual/variants-core";
import {
  type AppFacts,
  type ScreenPartFacts,
  type ScreenSummary,
  unreadableLayoutMessage,
} from "@codual/variants-runner";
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

/** Why the Selector has no parts for the screen, when Codual can't read its layout. */
export function layoutNoteOf(facts: AppFacts, screen: string): string | undefined {
  const unread = facts.unreadableLayout(screen);
  return unread === undefined ? undefined : `${unreadableLayoutMessage(unread)}.`;
}

/** Says quietly that the screen list may be missing some, when the scan left part of the project out. */
export function unscannedNote({ truncated, unreadable }: AppFacts["skipped"]): string | undefined {
  const why = [
    truncated && "the project is too large to read in full",
    unreadable.length === 1 && `Codual couldn't open ${unreadable[0]}`,
    unreadable.length > 1 && `Codual couldn't open ${unreadable.length} folders`,
  ].filter((each) => each !== false);
  return why.length === 0 ? undefined : `Some screens are missing: ${why.join("; ")}`;
}

export interface SnapshotInput {
  project: { name: string; branch: string; agent: string; canFind: boolean };
  screens: readonly ScreenSummary[];
  state: WorkspaceState;
  screen: ScreenSummary;
  screenState: ScreenState;
  /** The open screen's tree with the variants of asks still being answered. */
  tree: Tree;
  /** The variant asks from outside the page grow from: the one the page shows, or the picked one. */
  viewing: string;
  /** Its variants Codual has turned a draft of down in an ask still being answered. */
  rejected: ReadonlySet<string>;
  suggestions: SuggestionRecord[];
  /** Why the open screen's parts can't be picked, when its layout can't be read. */
  layoutNote: string | undefined;
  /** What the scan left out, when it left anything. */
  unscanned: string | undefined;
  error: string | null;
}

const isShown = ({ status }: Variant) => status.state !== "failed" && status.state !== "rejected";

/**
 * What the page shows: the project, and the open screen's tree, asks and previews. A variant that failed is left
 * out, since a replacement takes its place; its reason stays in the saved tree and the run's log.
 */
export function snapshotOf(input: SnapshotInput): Snapshot {
  const { screen, screenState, state } = input;
  const platform = platformOf(screen);
  const variants = input.tree.variants.filter(isShown);
  const kept = new Set(variants.map((variant) => variant.id));
  const details = Object.fromEntries(
    variants.map((variant) => {
      const view = screenState.views[variant.id];
      const image = view?.image ?? null;
      const shown = {
        id: screen.id,
        image:
          image === null
            ? null
            : { kind: "real" as const, src: `${API.previews}${image.file}`, seconds: image.seconds },
        regions: view?.regions ?? [],
        ...(variant.parent === null && input.layoutNote !== undefined && { layoutNote: input.layoutNote }),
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
      ...(input.unscanned !== undefined && { unscanned: input.unscanned }),
      screens: input.screens.map((each) => ({
        kind: "screen",
        id: each.id,
        name: each.name,
        variants: (state.screens[each.id]?.tree.variants.filter(isShown).length ?? 1) - 1,
      })),
    },
    screen: screen.id,
    tree: { ...input.tree, variants },
    viewing: input.viewing,
    details,
    asks: screenState.asks.map((ask) => ({ ...ask, variants: ask.variants.filter((id) => kept.has(id)) })),
    fixed: screenState.fixed,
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
