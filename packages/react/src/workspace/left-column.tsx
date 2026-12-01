import { Composer } from "../asks/composer.js";
import { CurrentIntro } from "../asks/current-intro.js";
import { DetailsPanel } from "../asks/details-panel.js";
import { VariantActions } from "../asks/variant-actions.js";
import { NameFailure } from "../asks/variant-name.js";
import { versionsOf } from "../tree/versions.js";
import type { ActionOutcome } from "../types.js";
import { previewStatus } from "../variant-state.js";
import { askingOf } from "./asking.js";
import { roundActionsOf } from "./retry.js";
import type { ShownView } from "./shown-view.js";
import { roundmatesOf, siblingsOf } from "./siblings.js";
import { renamingOf } from "./use-naming.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

interface LeftColumnProps {
  readonly model: WorkspaceModel;
  readonly view: ShownView;
}

/** The left column: Details for what the phone shows, with what you can do with it, then the ask box. */
export function LeftColumn({ model, view }: LeftColumnProps) {
  const { source, snapshot, asks, pending, naming } = model;
  const { tree, details } = snapshot;
  const { shown, base, shownDetails, platform } = view;
  const asking = askingOf(model, view);
  const retryPreview = source.retryPreview?.bind(source);
  const undoUse = source.undoUse?.bind(source);
  const act = (kind: "use" | "undo", run: (variantId: string) => Promise<ActionOutcome> | undefined) =>
    pending.run(kind, shown.id, () => run(shown.id));
  const action = pending.actionOf(shown.id);
  const error = action.kind === "failed" ? null : (pending.askFailure ?? snapshot.error);
  const roundmates = roundmatesOf(asks, tree, shown.id);
  return (
    <DetailsPanel
      tree={tree}
      details={details}
      asks={asks}
      versions={versionsOf(tree.variants[0]?.id ?? "", asks)}
      shown={shown}
      renaming={renamingOf(naming, snapshot, shown.id)}
      base={base.id}
      onPreview={model.preview}
      stop={asking.stop}
      roundActions={roundActionsOf(model, view)}
      actions={
        <VariantActions
          variant={shown}
          name={shownDetails?.name ?? shown.id}
          nameOf={(id) => details[id]?.name ?? id}
          status={previewStatus(shown, shownDetails, platform)}
          used={snapshot.used}
          action={action}
          diffUrl={source.diffUrl?.(shown.id)}
          onUse={() => act("use", (id) => source.use(id))}
          isBase={view.isShownBase}
          onContinue={() => source.pick(shown.id)}
          onUndo={undoUse && (() => act("undo", undoUse))}
          onRedraw={retryPreview && (() => retryPreview(shown.id))}
          siblings={siblingsOf(roundmates, shown.id, model.preview)}
        />
      }
      current={
        <CurrentIntro
          screenName={view.screenName}
          count={model.askBox.count}
          suggestions={snapshot.suggestions}
          onSuggest={asking.suggest}
          continuing={
            view.hasBase ? { baseName: view.baseName, onContinue: () => source.pick(shown.id) } : null
          }
        />
      }
    >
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
    </DetailsPanel>
  );
}
