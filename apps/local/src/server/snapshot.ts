import { archivedVariants, type Platform, type Tree, type Variant } from "@codual/variants-core";
import { type AppFacts, type ScreenSummary, unreadableLayoutMessage } from "@codual/variants-runner";
import { API, type PreviewPhase, type SavedReference, type Snapshot, type SuggestionRecord } from "../api.js";
import { notArchivable } from "./archive.js";
import { emptyWhy } from "./empty-why.js";
import { afterLastTry, classifyFailure } from "./preview-failure.js";
import type { EmptyAsk, ScreenState, VariantView, WorkspaceState } from "./store.js";

/** The original screen's id in every variants tree. */
export const ROOT_ID = "original";
const ROOT_NAME = "Current";

const PLATFORMS: Readonly<Record<ScreenSummary["framework"], Platform>> = {
  swiftui: "ios",
  compose: "android",
  "react-native": "react-native",
};

export const platformOf = (screen: ScreenSummary): Platform => PLATFORMS[screen.framework];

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
  /** Its variants Codual has turned a draft of down in an ask still being answered. */
  rejected: ReadonlySet<string>;
  /** Whether the screen's queue waits for Start. */
  isQueueHeld: boolean;
  /** Where a variant's preview is while it waits or is drawn; undefined when nothing is drawing it. */
  livePreview: (variantId: string) => PreviewPhase | undefined;
  /** Whether a variant's failed preview has had every automatic try. */
  isOutOfTries: (variantId: string) => boolean;
  /**
   * While this session remembers the used variant's use, so it can be undone: how many files it wrote, and the
   * variant it replaced, if any.
   */
  lastUse: { files: number; replaced: string | undefined } | undefined;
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
  const emptyAsk = screenState.emptyAsks.at(-1);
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
      const name = variant.parent === null ? ROOT_NAME : givenOrOwnName(screenState, variant);
      const isFixing = variant.status.state === "drafting" && input.rejected.has(variant.id);
      return [
        variant.id,
        {
          name,
          summary: variant.summary ?? "",
          isFixing,
          screens: { [platform]: [shown] },
          seconds: view?.seconds ?? null,
          ...previewOf(variant, view, input.livePreview(variant.id), input.isOutOfTries(variant.id)),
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
        variants: keptVariants(state.screens[each.id]),
      })),
    },
    screen: screen.id,
    tree: { ...input.tree, variants },
    details,
    asks: screenState.asks.map((ask) => shownAsk(ask, kept)),
    queue: {
      asks: screenState.queue.map(({ baseCommit: _baseCommit, ...ask }) => shownAsk(ask, kept)),
      isHeld: input.isQueueHeld,
    },
    emptyAsk: emptyAsk === undefined ? null : { ask: shownAsk(emptyAsk, kept), why: emptyWhy(emptyAsk) },
    starred: screenState.starred.filter((id) => kept.has(id)),
    archived: screenState.archived,
    notArchivable: Object.fromEntries(notArchivable(screenState)),
    fixed: screenState.fixed,
    used:
      screenState.used === null
        ? null
        : {
            variant: screenState.used,
            diffUrl: `${API.diff}?variant=${encodeURIComponent(screenState.used)}`,
            ...(input.lastUse !== undefined && { files: input.lastUse.files }),
            ...(input.lastUse?.replaced !== undefined && { replaced: input.lastUse.replaced }),
            canUndo: input.lastUse !== undefined,
          },
    suggestions: input.suggestions,
    error: input.error,
  };
}

/** How many designs a screen shows, leaving out your current screen and archived rounds. */
function keptVariants(screenState: ScreenState | undefined): number {
  if (screenState === undefined) return 0;
  const archived = archivedVariants(screenState.asks, screenState.archived);
  return screenState.tree.variants.filter(
    (each) => each.parent !== null && isShown(each) && !archived.has(each.id),
  ).length;
}

/** The name the person gave a variant, or else the agent's own label. */
const givenOrOwnName = ({ names }: ScreenState, { id, label }: Variant) => names[id] ?? label ?? id;

/**
 * Where a variant's preview is: live while it waits or is drawn, else drawn or failed as saved, with why in plain
 * words. A ready variant with none of these has nothing drawing it, so it reads as failed, never as busy.
 */
function previewOf(
  variant: Variant,
  view: VariantView | undefined,
  live: PreviewPhase | undefined,
  isOutOfTries: boolean,
): { preview?: PreviewPhase } {
  if (live !== undefined) return { preview: live };
  if (view?.image != null) return { preview: { phase: "ready" } };
  if (variant.status.state === "drafting") return {};
  if (view?.previewFailed !== true) return { preview: { phase: "failed", reason: "" } };
  const failure = classifyFailure(view.previewReason ?? "");
  // Only a simulator failure past its automatic tries offers Load again; the code's or the setup's never would draw.
  if (failure.kind === "simulator" && isOutOfTries)
    return { preview: { phase: "failed", reason: afterLastTry(failure), canLoadAgain: true } };
  return { preview: { phase: "failed", reason: failure.reason } };
}

/** A saved ask, or an empty one, as the page gets it, with only the variants still shown. */
const shownAsk = ({ references, unstarted: _unstarted, ...ask }: EmptyAsk, kept: ReadonlySet<string>) => ({
  ...ask,
  variants: ask.variants.filter((id) => kept.has(id)),
  ...(references !== undefined && { references: references.map(shownReference) }),
});

/** A saved reference as the page gets it: an image at the address this server serves it from. */
function shownReference(reference: SavedReference) {
  if (reference.kind === "link") return reference;
  const { file, ...rest } = reference;
  return { ...rest, src: `${API.references}${file}` };
}
