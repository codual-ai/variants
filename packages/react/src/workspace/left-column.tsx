import { Composer } from "../asks/composer.js";
import { CurrentIntro } from "../asks/current-intro.js";
import { DetailsPanel } from "../asks/details-panel.js";
import { SiblingStepper } from "../asks/variant-actions.js";
import { NameFailure } from "../asks/variant-name.js";
import { askingOf } from "./asking.js";
import { roundActionsOf } from "./retry.js";
import type { ShownView } from "./shown-view.js";
import { roundmatesOf, siblingsOf } from "./siblings.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

interface LeftColumnProps {
  readonly model: WorkspaceModel;
  readonly view: ShownView;
}

/** The left column: Details for what the phone shows, then the ask box. */
export function LeftColumn({ model, view }: LeftColumnProps) {
  const { snapshot, asks, pending, naming } = model;
  const { tree, details } = snapshot;
  const { shown, shownDetails } = view;
  const asking = askingOf(model, view);
  const error = pending.actionOf(shown.id).kind === "failed" ? null : (pending.askFailure ?? snapshot.error);
  const siblings = siblingsOf(roundmatesOf(asks, tree, shown.id), shown.id, model.preview);
  return (
    <DetailsPanel
      tree={tree}
      details={details}
      asks={asks}
      shown={shown}
      stop={asking.stop}
      roundActions={roundActionsOf(model, view)}
      siblings={siblings && <SiblingStepper name={shownDetails?.name ?? shown.id} siblings={siblings} />}
      current={
        <CurrentIntro
          screenName={view.screenName}
          count={model.askBox.count}
          suggestions={snapshot.suggestions}
          onSuggest={asking.suggest}
          continuingFrom={view.hasBase ? view.baseName : null}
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
