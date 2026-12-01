import { roundLabel } from "../ask-rounds.js";
import { Composer } from "../asks/composer.js";
import { RunningStrip } from "../asks/running-strip.js";
import { NameFailure } from "../asks/variant-name.js";
import { RoundsView } from "../tree/rounds-view.js";
import { canPreview } from "../variant-state.js";
import { askingOf } from "../workspace/asking.js";
import { roundActionsOf } from "../workspace/retry.js";
import type { ShownView } from "../workspace/shown-view.js";
import type { WorkspaceModel } from "../workspace/use-workspace-model.js";

interface LeftPanelProps {
  readonly model: WorkspaceModel;
  readonly view: ShownView;
  /** The variants shown on the phone in this visit, the latest last. */
  readonly visited: readonly string[];
}

/** The left panel: the rounds and their variants, then the running ask and the ask box. */
export function LeftPanel({ model, view, visited }: LeftPanelProps) {
  const { source, snapshot, asks, pending, naming } = model;
  const { tree, details } = snapshot;
  const { shown } = view;
  const asking = askingOf(model, view);
  const running = asks.find((ask) => ask.seconds === null);
  const isReady = (id: string) => tree.variants.some((variant) => variant.id === id && canPreview(variant));
  const error = pending.actionOf(shown.id).kind === "failed" ? null : (pending.askFailure ?? snapshot.error);
  return (
    <aside
      aria-label="Variants"
      className="flex min-h-0 min-w-0 flex-col border-r border-border bg-background"
    >
      {/* A screen's own: its selected round, Path only and open rounds start afresh on another screen. */}
      <RoundsView
        key={snapshot.screen}
        tree={tree}
        details={details}
        asks={asks}
        platform={view.platform}
        previewing={shown.id}
        base={view.base.id}
        visited={visited}
        roundActions={roundActionsOf(model, view)}
        starters={{
          screenName: view.screenName,
          count: model.askBox.count,
          suggestions: snapshot.suggestions,
          onSuggest: asking.suggest,
          continuingFrom: view.hasBase ? view.baseName : null,
        }}
        onPreview={model.preview}
        onRetryPreview={source.retryPreview?.bind(source)}
      />
      <div className="shrink-0 px-3 pt-2 pb-3">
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
        <Composer {...asking.composer}>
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
