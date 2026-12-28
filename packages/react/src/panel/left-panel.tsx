import { type ReactNode, useState } from "react";
import { roundLabel } from "../ask-rounds.js";
import { Composer } from "../asks/composer.js";
import { EmptyAskLine } from "../asks/empty-ask-line.js";
import { RunningStrip } from "../asks/running-strip.js";
import { NameFailure } from "../asks/variant-name.js";
import { isRunning } from "../shown-asks.js";
import { useThread } from "../thread/use-thread.js";
import { type PanelView, RoundsView } from "../tree/rounds-view.js";
import { cn } from "../ui/cn.js";
import { canPreview } from "../variant-state.js";
import { roundActionsOf } from "../workspace/ask-again.js";
import { askingOf } from "../workspace/asking.js";
import { emptyAskLineOf } from "../workspace/empty-ask.js";
import { queueActionsOf } from "../workspace/queue.js";
import type { ShownView } from "../workspace/shown-view.js";
import type { WorkspaceModel } from "../workspace/use-workspace-model.js";

interface LeftPanelProps {
  readonly model: WorkspaceModel;
  readonly view: ShownView;
  /** The variants shown on the phone in this visit, the latest last. */
  readonly visited: readonly string[];
  /** The Tree or the thread, kept while the page is open. */
  readonly panelView: PanelView;
  readonly onPanelViewChange: (panelView: PanelView) => void;
  /** A host's own control, first in the ask box's row of controls. */
  readonly accessory?: ReactNode;
  /** Whether Find inspiration shows: only where its gallery does. */
  readonly canFind: boolean;
  /** Whether the ask's line starts with the screen picker: only where the top bar's isn't. */
  readonly canPickScreen: boolean;
  /** Whether the ask box offers how many variants to make: only where the host doesn't pick it. */
  readonly canPickCount: boolean;
  /** Whether the rounds start with your current screen: only where the phone doesn't show it live already. */
  readonly showsCurrentScreen: boolean;
  /** Whether send is in the ask box's corner, with the chips above its row: only where the host asks for it. */
  readonly hasSendInCorner: boolean;
  /** Whether the design's note shows, in the Tree and the thread: only where nothing says it beside the phone. */
  readonly showsNote: boolean;
  readonly className?: string | undefined;
}

/** The left panel: the rounds and their variants, or the thread, then the running ask and the ask box. */
export function LeftPanel({
  model,
  view,
  visited,
  panelView,
  onPanelViewChange,
  accessory,
  canFind,
  canPickScreen,
  canPickCount,
  showsCurrentScreen,
  hasSendInCorner,
  showsNote,
  className,
}: LeftPanelProps) {
  const [isPickerOpen, setPickerOpen] = useState(false);
  const { source, snapshot, asks, pending, naming, stars, compare } = model;
  const archive = source.archive?.bind(source) ?? null;
  const { tree, details } = snapshot;
  const { shown } = view;
  const asking = askingOf(model, view);
  const running = asks.find(isRunning);
  const root = tree.variants[0]?.id ?? "";
  const thread = useThread({
    screen: snapshot.screen,
    asks,
    archived: snapshot.archived,
    shown: shown.id,
    root,
  });
  const isReady = (id: string) => tree.variants.some((variant) => variant.id === id && canPreview(variant));
  const emptyAsk = emptyAskLineOf(model, view);
  const error =
    model.designActions.progressOf(shown.id).kind === "failed"
      ? null
      : (pending.askFailure ?? snapshot.error);
  return (
    <aside
      aria-label="Variants"
      className={cn(
        "@container/panel flex min-h-0 min-w-0 flex-col border-r border-border bg-background",
        className,
      )}
    >
      {/* A screen's own: its selected round, Path only and open rounds start afresh on another screen. */}
      <RoundsView
        key={snapshot.screen}
        tree={tree}
        details={details}
        asks={asks}
        platform={view.platform}
        previewing={shown.id}
        visited={visited}
        panelView={panelView}
        onPanelViewChange={onPanelViewChange}
        thread={thread}
        roundActions={roundActionsOf(model, view)}
        queueActions={queueActionsOf(model, view)}
        starters={{
          screenName: view.screenName,
          count: model.askBox.count,
          showsCount: canPickCount,
          // A starter ask would send from the edited round's start, not your current screen.
          suggestions: model.editing === null ? snapshot.suggestions : [],
          onSuggest: asking.suggest,
        }}
        stars={stars}
        saved={snapshot.saved}
        pullRequests={snapshot.pullRequests}
        archived={model.archived}
        notArchivable={snapshot.notArchivable}
        onArchive={archive && ((rounds, isArchived) => archive(snapshot.screen, rounds, isArchived))}
        isComparing={compare.isOn}
        compared={compare.state.kind === "comparing" ? compare.state.second.id : null}
        onPreview={compare.isOn ? compare.choose : model.preview}
        onLoadAgain={source.retryPreview?.bind(source)}
        showsCurrentScreen={showsCurrentScreen}
        showsNote={showsNote}
      />
      <div data-variants-part="ask-area" className="shrink-0 px-4 pt-2 pb-3">
        {running !== undefined && (
          <RunningStrip
            ask={running}
            round={roundLabel(running)}
            ready={running.variants.filter(isReady).length}
            stop={asking.stop}
          />
        )}
        {naming?.edits.map((edit) => (
          <NameFailure key={edit.variant} edit={edit} naming={naming} onAnswered={model.focusComposer} />
        ))}
        {stars !== null && stars.failure !== null && (
          <p role="alert" className="pb-1 text-variants-meta text-muted-foreground">
            {stars.failure}
          </p>
        )}
        {emptyAsk !== null && <EmptyAskLine {...emptyAsk} />}
        <Composer
          {...asking.composer}
          from={{
            ...asking.composer.from,
            screen: canPickScreen
              ? {
                  screens: snapshot.project.screens,
                  unscanned: snapshot.project.unscanned,
                  current: snapshot.screen,
                  onOpen: model.openScreen,
                  isOpen: isPickerOpen,
                  onOpenChange: setPickerOpen,
                }
              : null,
          }}
          mode={canPickCount ? asking.composer.mode : { ...asking.composer.mode, onCountChange: undefined }}
          accessory={accessory}
          hasSendInCorner={hasSendInCorner}
          find={canFind ? asking.composer.find : { ...asking.composer.find, onOpen: undefined }}
        >
          {error !== null && (
            <p role="alert" className="border-b border-border bg-muted/50 px-3 py-2 text-variants-meta">
              {error}
            </p>
          )}
        </Composer>
      </div>
    </aside>
  );
}
