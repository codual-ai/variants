import type { Variant } from "@codual/variants-core/browser";
import { LoaderCircle } from "lucide-react";
import type { KeyboardEvent } from "react";
import { askText, quoted, roundLabel, sourceName } from "../ask-rounds.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { roundsBelow } from "./outline.js";
import { RoundBadge } from "./round-row.js";
import { nameOf, roundStatus, roundTitle, roundWords, type TreeData, variantsOf } from "./tree-data.js";
import { CURRENT_ROW, type OutlineView } from "./use-outline-view.js";
import { VariantCard } from "./variant-card.js";
import type { Versions } from "./versions.js";

interface RoundSectionProps {
  readonly data: TreeData;
  readonly view: OutlineView;
  readonly versions: Versions;
  readonly previewing: string;
  readonly base: string;
  readonly onPreview: (variantId: string) => void;
  readonly onRetryPreview: ((variantId: string) => void) | undefined;
}

/** What the section shows: a round, or your current screen as a round of one. */
interface Shown {
  readonly heading: string;
  readonly from: string;
  readonly asked: string;
  readonly status: string;
  readonly cards: readonly Variant[];
  readonly grown: readonly string[];
}

function shownIn(data: TreeData, selected: string): Shown {
  const ask = data.outline.rounds.get(selected)?.ask;
  if (selected === CURRENT_ROW || ask === undefined) {
    const grown = data.outline.childrenOf.get(null) ?? [];
    return {
      heading: "Your current screen",
      from: data.root.branch,
      asked: "",
      status: "",
      cards: [data.root],
      grown,
    };
  }
  return {
    heading: roundLabel(ask),
    from: `from ${sourceName(ask, data.details)}`,
    asked: quoted(askText(ask), ask.quickAsk === null),
    status: roundStatus(data, ask),
    cards: variantsOf(data, ask),
    grown: data.outline.childrenOf.get(ask.id) ?? [],
  };
}

/** ← → step along the round's cards, putting each on the phone, as the tree's cards always did. */
function stepCards(event: KeyboardEvent<HTMLUListElement>, onPreview: (variantId: string) => void) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const focused = event.target instanceof HTMLElement ? event.target.dataset.variant : undefined;
  if (step === undefined || focused === undefined) return;
  const cards = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-variant]")];
  const next = cards[cards.findIndex((card) => card.dataset.variant === focused) + step];
  if (next?.dataset.variant === undefined) return;
  event.preventDefault();
  next.focus();
  if (next.getAttribute("aria-disabled") !== "true") onPreview(next.dataset.variant);
}

/** The selected round under the tree: what was asked, its variants as cards, and the rounds that grew from it. */
export function RoundSection(props: RoundSectionProps) {
  const { data, view, versions, previewing } = props;
  const shown = shownIn(data, view.selected);
  const shownDesign = versions.designOf.get(previewing) ?? previewing;
  const tabStop = shown.cards.some((card) => card.id === previewing) ? previewing : shown.cards[0]?.id;
  return (
    <section
      aria-label={shown.heading}
      className="min-h-0 flex-1 overflow-auto px-4 pt-3.5 pb-5 text-variants-body"
    >
      <div className="flex min-w-0 items-baseline gap-1.5">
        <h3 className="shrink-0 text-variants-title">{shown.heading}</h3>
        <span className="truncate text-muted-foreground">· {shown.from}</span>
        {shown.status !== "" && (
          <span className="inline-flex shrink-0 items-center gap-1 text-variants-meta text-muted-foreground">
            <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:hidden" />
            {shown.status}
          </span>
        )}
      </div>
      {shown.asked !== "" && <p className="mt-2 break-words">{shown.asked}</p>}
      <ul
        aria-label="Round variants"
        onKeyDown={(event) => stepCards(event, props.onPreview)}
        className="mt-3.5 grid grid-cols-3 gap-2.5"
      >
        {shown.cards.map((variant, index) => (
          <li key={variant.id}>
            <VariantCard
              variant={variant}
              details={data.details[variant.id]}
              platform={data.platform}
              round={shown.heading}
              place={index + 1}
              of={shown.cards.length}
              isOnPhone={shownDesign === variant.id}
              isTabStop={tabStop === variant.id}
              versions={versions.of.get(variant.id) ?? []}
              byId={data.byId}
              previewing={previewing}
              base={props.base}
              roundsBelow={variant.id === data.root.id ? 0 : roundsBelow(data.outline, variant.id)}
              onPreview={props.onPreview}
              onRetry={props.onRetryPreview}
              onShowGrown={() => view.showGrownFrom(variant.id)}
            />
          </li>
        ))}
      </ul>
      {shown.grown.length > 0 && (
        <GrewFrom data={data} view={view} heading={shown.heading} grown={shown.grown} />
      )}
    </section>
  );
}

interface GrewFromProps {
  readonly data: TreeData;
  readonly view: OutlineView;
  readonly heading: string;
  readonly grown: readonly string[];
}

/** "Grew from Round 1": each round grown from this one's variants; clicking one selects it. */
function GrewFrom({ data, view, heading, grown }: GrewFromProps) {
  return (
    <div className="mt-4 border-t border-border pt-3">
      <h4 className="mb-2 text-variants-meta font-medium text-muted-foreground">Grew from {heading}</h4>
      <ul className="flex flex-col gap-1.5">
        {grown.map((round) => {
          const ask = data.outline.rounds.get(round)?.ask;
          if (ask === undefined) return null;
          return (
            <li key={round}>
              <button
                type="button"
                aria-label={roundWords(data, ask)}
                onClick={() => view.select(round)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border px-2.5 py-2 text-left hover:bg-accent",
                  FOCUS_RING,
                )}
              >
                <RoundBadge look="plain">{ask.place?.number}</RoundBadge>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{roundTitle(data, ask)}</span>
                  <span className="block truncate text-variants-meta text-muted-foreground">
                    from {nameOf(data, ask.from)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
