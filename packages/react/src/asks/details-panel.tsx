import type { Tree, Variant } from "@codual/variants-core/browser";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { askText, roundLabel, sourceName } from "../ask-rounds.js";
import { fixedReceipt } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import { VersionList } from "../tree/version-list.js";
import type { Versions } from "../tree/versions.js";
import type { Ask, VariantDetails } from "../types.js";
import { canPreview } from "../variant-state.js";
import { type RoundActions, RoundMessage } from "./round-message.js";
import { RunningStrip, type StopControl } from "./running-strip.js";
import { type Renaming, VariantName } from "./variant-name.js";

/** Why a round came back short, in plain words that never say a variant failed. */
const ENDED_LINES: Readonly<Record<NonNullable<Ask["ended"]>, string>> = {
  exhausted: "These are the design directions that fit what you’ve locked. Unlock something to explore more.",
  interrupted: "Stopped early. Ask again to continue.",
  stopped: "You stopped this ask. Ready variants are kept.",
};

interface DetailsPanelProps {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly asks: readonly ShownAsk[];
  readonly versions: Versions;
  /** The variant on the phone, which the panel is about. */
  readonly shown: Variant;
  /** The variant on the phone, to rename; `null` while its name can't be changed. */
  readonly renaming: Renaming | null;
  readonly base: string;
  readonly onPreview: (variantId: string) => void;
  /** Stops the running ask; `null` when none runs or the source can't stop one. */
  readonly stop: StopControl | null;
  /** What you can do with a variant: step through its round, Continue, Apply to code; shown under its name. */
  readonly actions: ReactNode;
  /** A round's Retry and Edit, on its message. */
  readonly roundActions: (ask: Ask, round: string) => RoundActions;
  /** What it shows for your current screen: an intro and asks to start from. */
  readonly current: ReactNode;
  /** The composer, docked at the bottom. */
  readonly children: ReactNode;
}

/**
 * The left column, about what the phone shows: the round a variant came from, its name and why, what it kept and its
 * versions; for your current screen, an intro instead. The running ask and the ask box sit at the bottom.
 */
export function DetailsPanel(props: DetailsPanelProps) {
  const { tree, asks, stop, children } = props;
  const running = asks.find((ask) => ask.seconds === null);
  const isReady = (id: string) => tree.variants.some((variant) => variant.id === id && canPreview(variant));
  return (
    <aside aria-label="Details" className="flex min-h-0 min-w-0 flex-col border-r border-border bg-muted/40">
      <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pt-5 pb-3">
        {props.shown.parent === null ? props.current : <VariantDetailsView {...props} />}
      </div>
      <div className="shrink-0 px-3 pb-3">
        {running !== undefined && (
          <RunningStrip
            ask={running}
            round={roundLabel(running)}
            ready={running.variants.filter(isReady).length}
            stop={stop}
          />
        )}
        {children}
      </div>
    </aside>
  );
}

/**
 * A variant's round as a message (its ask, references, and why it came back short), its name with what you can do with it, its why, what it
 * kept, and its versions when it was refined.
 */
function VariantDetailsView(props: DetailsPanelProps) {
  const { tree, details, asks, versions, shown, renaming, base, onPreview, actions, roundActions } = props;
  const design = versions.designOf.get(shown.id) ?? shown.id;
  const round = asks.find((ask) => ask.variants.includes(design));
  const madeIt = asks.find((ask) => ask.variants.includes(shown.id));
  const own = details[shown.id];
  const receipt = madeIt === undefined ? null : fixedReceipt(madeIt.selection, madeIt.keep);
  const designVariant = tree.variants.find((variant) => variant.id === design);
  const designVersions = versions.of.get(design) ?? [];
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  return (
    <div className="flex flex-col gap-3">
      {round !== undefined && (
        <RoundMessage
          round={roundLabel(round)}
          text={askText(round)}
          isTyped={round.quickAsk === null}
          references={round.references}
          from={sourceName(round, details)}
          ended={round.ended === undefined ? null : ENDED_LINES[round.ended]}
          actions={roundActions(round, roundLabel(round))}
        />
      )}
      <h2 className="text-variants-title text-balance">
        {renaming !== null && own !== undefined ? (
          <VariantName
            key={shown.id}
            {...renaming}
            name={own.name}
            place="details"
            className="-mx-1.5 px-1.5 text-balance wrap-anywhere"
          />
        ) : (
          (own?.name ?? (canPreview(shown) ? shown.id : "Drafting…"))
        )}
      </h2>
      {actions}
      {own?.summary ? <p className="text-variants-body text-muted-foreground">{own.summary}</p> : null}
      {receipt !== null && (
        <p className="flex items-center gap-2 text-variants-meta text-muted-foreground">
          <Check aria-hidden className="size-3.5 shrink-0 text-variants-success" />
          {receipt}
        </p>
      )}
      {designVariant !== undefined && designVersions.length > 0 && (
        <VersionList
          design={designVariant}
          versions={designVersions}
          byId={byId}
          previewing={shown.id}
          base={base}
          onPreview={onPreview}
        />
      )}
    </div>
  );
}
