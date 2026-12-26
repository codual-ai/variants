import { nearestKept, type Tree } from "@codual/variants-core/browser";
import { LoaderCircle } from "lucide-react";
import { Tabs } from "radix-ui";
import { type RefObject, useRef } from "react";
import { variantCount } from "../ask-summary.js";
import { StarterAsks } from "../asks/starter-asks.js";
import { isRunning, queuedCount, type ShownAsk } from "../shown-asks.js";
import { AskThread } from "../thread/ask-thread.js";
import type { ThreadState } from "../thread/use-thread.js";
import { SEGMENT, SEGMENT_IN_BAR, SEGMENTS } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { HIDDEN_WHEN_NARROW, HIDDEN_WHEN_NARROWEST } from "../ui/narrow.js";
import { previewStatus } from "../variant-state.js";
import {
  ArchivedButton,
  ArchivedHeader,
  ArchivedList,
  ArchiveNotes,
  ChoosingHeader,
} from "./archive-views.js";
import { EmptyTree } from "./empty-tree.js";
import { buildOutline } from "./outline.js";
import { RoundSection } from "./round-section.js";
import { StarredToggle } from "./starred.js";
import { repeatedTitles, type TreeData } from "./tree-data.js";
import { PathOnlyChip, TreeOptions } from "./tree-options.js";
import { TreeOutline } from "./tree-outline.js";
import { TreeSplit } from "./tree-split.js";
import { type Archive, type SaveArchived, useArchive } from "./use-archive.js";
import { CURRENT_ROW, type OutlineView, useOutlineView } from "./use-outline-view.js";
import { versionsOf } from "./versions.js";

interface RoundsViewProps
  extends Pick<
    TreeData,
    | "details"
    | "platform"
    | "previewing"
    | "roundActions"
    | "queueActions"
    | "starters"
    | "stars"
    | "saved"
    | "pullRequests"
    | "isComparing"
    | "compared"
    | "onPreview"
    | "onLoadAgain"
    | "showsCurrentScreen"
    | "showsNote"
  > {
  readonly tree: Tree;
  /** The rounds listed, with failed variants already left out. */
  readonly asks: readonly ShownAsk[];
  /** The archived rounds, in the order asked. */
  readonly archived: readonly ShownAsk[];
  /** The rounds that can't be archived now, and why. */
  readonly notArchivable: Readonly<Record<string, string>>;
  /** Archives or restores rounds; `null` when the source can't. */
  readonly onArchive: SaveArchived | null;
  /** The variants shown on the phone in this visit, the latest last. */
  readonly visited: readonly string[];
  readonly panelView: PanelView;
  readonly onPanelViewChange: (panelView: PanelView) => void;
  readonly thread: ThreadState;
}

/** The panel's two views, in order, as its switch names them. */
const PANEL_VIEWS = [
  { value: "tree", label: "Tree" },
  { value: "thread", label: "Thread" },
] as const;

export type PanelView = (typeof PANEL_VIEWS)[number]["value"];

/** A view fills the panel under the switch. */
const VIEW = "flex min-h-0 flex-1 flex-col outline-none";

const roundCount = (count: number) => (count === 1 ? "1 round" : `${count} rounds`);

/**
 * The switch between the panel's views over the same rounds: the Tree, the rounds as an outline on top, each nested
 * under the round it grew from, and the selected round's variants as cards below; or the thread.
 */
export function RoundsView({
  tree,
  asks,
  visited,
  panelView,
  onPanelViewChange,
  thread,
  archived,
  notArchivable,
  onArchive,
  ...shared
}: RoundsViewProps) {
  const { details, platform, previewing, isComparing, onPreview } = shared;
  const [root] = tree.variants;
  const outline = buildOutline(asks);
  const phoneRound = outline.roundOf.get(previewing) ?? null;
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const isDrawn = (id: string) => {
    const variant = byId.get(id);
    return variant !== undefined && previewStatus(variant, details[id], platform).kind === "ready";
  };
  // What a round puts on the phone, of the cards that show: the one last shown from it, or else its first with a picture.
  const variantFor = (round: string, showsCard: (id: string) => boolean) =>
    round === CURRENT_ROW
      ? root?.id
      : (visited.findLast((id) => outline.roundOf.get(id) === round && showsCard(id)) ??
        outline.rounds.get(round)?.variants.find((id) => isDrawn(id) && showsCard(id)));
  const archive = useArchive({ outline, archived, notArchivable, save: onArchive });
  const view = useOutlineView({
    outline,
    previewing,
    isComparing,
    phoneRound,
    starred: shared.stars?.starred ?? null,
    showsEveryRow: archive?.mode === "choosing",
    showsCurrentScreen: shared.showsCurrentScreen,
    variantFor,
    onPreview,
  });
  const options = useRef<HTMLButtonElement>(null);
  const showsArchived = archive?.mode === "archived";
  if (root === undefined) return null;
  const archivedIds = new Set(archived.flatMap(({ variants }) => variants));
  const data: TreeData = {
    ...shared,
    archive,
    outline,
    byId,
    repeatedTitles: repeatedTitles(asks),
    root,
    originalOf: ({ from }) => byId.get(nearestKept(tree, from, archivedIds)) ?? root,
    phoneRound,
    versions: versionsOf(previewing, root.id, asks, archivedIds),
  };
  return (
    <Tabs.Root
      value={panelView}
      onValueChange={(value) => {
        const next = PANEL_VIEWS.find((each) => each.value === value);
        if (next !== undefined) onPanelViewChange(next.value);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <PanelHeader
        asks={asks}
        rounds={panelView === "tree" ? asks.filter(({ isArchived }) => !isArchived).length : null}
        view={view}
        archive={archive}
        options={options}
      />
      <Tabs.Content value="tree" className={VIEW}>
        {archive !== null && <ArchiveNotes archive={archive} />}
        {asks.length === 0 && !showsArchived ? (
          <div className="variants-scroll flex min-h-0 flex-1 flex-col gap-2 border-b border-border">
            <div className="w-full px-4 pt-4">
              <StarterAsks {...shared.starters} />
            </div>
            <EmptyTree count={shared.starters.count} />
            {archive !== null && <ArchivedButton archive={archive} />}
          </div>
        ) : (
          <TreeSplit
            tree={<RoundsList data={data} view={view} />}
            section={<RoundSection data={data} view={view} />}
            // The archived rounds have the tree's place, so they show whatever the cards have taken.
            isExpanded={view.isExpanded && !showsArchived}
            hasNote={data.showsNote}
          />
        )}
      </Tabs.Content>
      <Tabs.Content value="thread" className={VIEW}>
        <AskThread
          data={data}
          thread={thread}
          onShowRound={(round) => {
            onPanelViewChange("tree");
            view.show(round);
          }}
        />
      </Tabs.Content>
    </Tabs.Root>
  );
}

/** The rounds' tree, or the archived rounds in its place. */
function RoundsList({ data, view }: { readonly data: TreeData; readonly view: OutlineView }) {
  if (data.archive?.mode === "archived") return <ArchivedList data={data} archive={data.archive} />;
  return <TreeOutline data={data} view={view} />;
}

interface PanelHeaderProps {
  readonly asks: readonly ShownAsk[];
  /** How many kept rounds there are, in the Tree; `null` in the thread, which shows no counts. */
  readonly rounds: number | null;
  readonly view: OutlineView;
  readonly archive: Archive | null;
  /** The ⋯ menu's button, which takes the keyboard back from the chip and from choosing what to archive. */
  readonly options: RefObject<HTMLButtonElement | null>;
}

// At least as tall as the host says; a second row only when the buttons need it.
const HEADER =
  "flex min-h-(--variants-header-height) shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 py-1.5 border-b border-border px-4 text-variants-body";

/**
 * The switch, then in the Tree "1 running · 2 in the queue · 18 rounds · 38 variants", the Path only chip while it is
 * on, Starred and the ⋯ menu; while choosing what to archive, or over what is, those instead.
 */
function PanelHeader({ asks, rounds, view, archive, options }: PanelHeaderProps) {
  if (rounds !== null && archive?.mode === "choosing")
    return (
      <div className={HEADER}>
        <ChoosingHeader archive={archive} returnTo={options} />
      </div>
    );
  if (rounds !== null && archive?.mode === "archived")
    return (
      <div className={HEADER}>
        <ArchivedHeader archive={archive} returnTo={options} />
      </div>
    );
  return (
    <div className={HEADER}>
      <Tabs.List aria-label="View" className={SEGMENTS}>
        {PANEL_VIEWS.map(({ value, label }) => (
          <Tabs.Trigger key={value} value={value} className={cn(SEGMENT, SEGMENT_IN_BAR)}>
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {rounds !== null && (
        <RoundCounts asks={asks} rounds={rounds} view={view} archive={archive} options={options} />
      )}
    </div>
  );
}

/** "1 running · 2 in the queue · 18 rounds · 38 variants", the Path only chip while it is on, Starred and the ⋯ menu. */
function RoundCounts({
  asks,
  rounds,
  view,
  archive,
  options,
}: PanelHeaderProps & { readonly rounds: number }) {
  const made = asks.reduce((total, ask) => total + ask.variants.length, 0);
  const running = asks.filter(isRunning).length;
  const queued = queuedCount(asks);
  const started = rounds - queued;
  return (
    <>
      {/* Takes the room the buttons leave, and ends in "…" when that isn't enough; what's being made comes first. */}
      <span className="min-w-0 flex-1 basis-0 truncate text-variants-meta font-normal text-muted-foreground">
        {running > 0 && (
          <>
            <LoaderCircle
              aria-hidden
              className="mr-1 inline size-3.5 animate-spin align-[-2px] motion-reduce:animate-none"
            />
            {running}
            <span className={HIDDEN_WHEN_NARROW}> running</span>
            <span className={HIDDEN_WHEN_NARROWEST}> · </span>
          </>
        )}
        {queued > 0 && (
          <span className={HIDDEN_WHEN_NARROW}>
            <span>{queued} in the queue</span>
            {" · "}
          </span>
        )}
        <span className={cn(rounds > 0 && HIDDEN_WHEN_NARROWEST)}>
          {started > 0 && roundCount(started)}
          <span className={cn(started > 0 && HIDDEN_WHEN_NARROW)}>
            {started > 0 && " · "}
            {variantCount(made)}
          </span>
        </span>
      </span>
      {rounds > 0 && view.isPathOnly && (
        <PathOnlyChip
          onTurnOff={() => {
            view.setPathOnly(false);
            options.current?.focus();
          }}
        />
      )}
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {rounds > 0 && view.starred !== null && <StarredToggle view={view.starred} />}
        {rounds > 0 && (
          <TreeOptions view={view} onStartChoosing={archive?.choose ?? null} triggerRef={options} />
        )}
      </span>
    </>
  );
}
