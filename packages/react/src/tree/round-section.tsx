import type { Variant } from "@codual/variants-core/browser";
import { ChevronLeft, Maximize2, Minimize2 } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { roundLabel } from "../ask-rounds.js";
import { AskEndLine } from "../asks/ask-end-line.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { hasPicture } from "../variant-state.js";
import { CardGroup, type CardSize, revealPhoneCard } from "./card-group.js";
import { CurrentSection, SECTION, SECTION_LIST } from "./current-section.js";
import { RoundTitle, TitleRow } from "./round-title.js";
import { nameOf, type TreeData, variantsIn } from "./tree-data.js";
import type { OutlineView } from "./use-outline-view.js";

interface RoundSectionProps {
  readonly data: TreeData;
  readonly view: OutlineView;
}

/** The selected round under the list of rounds, or your current screen. Expanded, it takes the rounds' place, with larger cards. */
export function RoundSection(props: RoundSectionProps) {
  const { data, view } = props;
  // Kept here, not in the round's section, so the versions stay while the phone moves to one in another round; they
  // close once it shows another design.
  const [versionsOpen, setVersionsOpen] = useState<VersionsOpen | null>(null);
  if (versionsOpen !== null && data.versions?.original !== versionsOpen.original) setVersionsOpen(null);
  const ask = data.outline.rounds.get(view.selected);
  if (ask !== undefined)
    return <AskedSection ask={ask} versionsOpen={versionsOpen} onVersionsOpen={setVersionsOpen} {...props} />;
  return (
    <CurrentSection
      data={data}
      size={sizeOf(view)}
      end={<ExpandButton data={data} view={view} variants={[]} />}
    />
  );
}

/** The versions shown in a round's place: of which design, and the height its cards had, to keep; `null` expanded. */
interface VersionsOpen {
  readonly original: string;
  readonly height: number | null;
}

interface AskedSectionProps extends RoundSectionProps {
  readonly ask: ShownAsk;
  readonly versionsOpen: VersionsOpen | null;
  readonly onVersionsOpen: (versionsOpen: VersionsOpen | null) => void;
}

/**
 * A round: what was asked, how it ended, and its variants as cards. Only the cards scroll. While the design on the
 * phone has versions, "4 versions" swaps the cards for them, in the same room.
 */
function AskedSection({ data, view, ask, versionsOpen, onVersionsOpen }: AskedSectionProps) {
  const list = useRef<HTMLDivElement>(null);
  const versions = shownVersions(data, view);
  const isOpen = versions !== null && versionsOpen?.original === versions.original;
  // Swapping the cards replaces the button pressed, so the keyboard goes to the one that swaps them back.
  const swapButton = useRef<HTMLButtonElement>(null);
  const hasSwapped = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the swap says when, not what
  useEffect(() => {
    if (hasSwapped.current) swapButton.current?.focus();
    hasSwapped.current = false;
  }, [isOpen]);
  const swap = (next: VersionsOpen | null) => {
    hasSwapped.current = true;
    onVersionsOpen(next);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: the phone, the round and the layout say when, not what
  useEffect(() => {
    if (list.current !== null && !revealPhoneCard(list.current)) list.current.scrollTop = 0;
  }, [data.previewing, view.selected, view.isExpanded, isOpen]);
  const expand = <ExpandButton data={data} view={view} variants={isOpen ? versions.cards : ask.variants} />;
  // The versions take the room the round's cards had, so the area doesn't change size; more scroll.
  const keptHeight = isOpen && !view.isExpanded ? versionsOpen.height : null;
  return (
    <section aria-label={roundLabel(ask)} className={SECTION}>
      {isOpen ? (
        <TitleRow end={expand}>
          <BackToRound
            ref={swapButton}
            round={roundLabel(ask)}
            heading={versions.heading}
            onBack={() => swap(null)}
          />
        </TitleRow>
      ) : (
        <>
          <RoundTitle
            data={data}
            ask={ask}
            start={
              versions !== null && (
                <Button
                  ref={swapButton}
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    swap({
                      original: versions.original,
                      height: view.isExpanded ? null : (list.current?.offsetHeight ?? null),
                    })
                  }
                >
                  {versions.count}
                </Button>
              )
            }
            end={expand}
          />
          <AskEndLine ask={ask} />
          {ask.isQueued && (
            <p className="text-variants-meta text-muted-foreground">{data.queueActions(ask).words}</p>
          )}
        </>
      )}
      <div
        ref={list}
        className={SECTION_LIST}
        style={keptHeight === null ? undefined : { height: keptHeight }}
      >
        {isOpen ? (
          <CardGroup
            data={data}
            label={versions.heading}
            group={versions.heading}
            cards={variantsIn(data, versions.cards)}
            labelOf={versions.labelOf}
            size={sizeOf(view)}
          />
        ) : (
          <RoundCards data={data} view={view} ask={ask} />
        )}
      </div>
    </section>
  );
}

interface BackToRoundProps {
  readonly ref: RefObject<HTMLButtonElement | null>;
  readonly round: string;
  readonly heading: string;
  readonly onBack: () => void;
}

/** "‹ Round 1 · Versions of Warm glow", in the round's title while its versions show, which swaps its cards back. */
function BackToRound({ ref, round, heading, onBack }: BackToRoundProps) {
  return (
    <Button
      ref={ref}
      variant="ghost"
      size="sm"
      aria-label={`Back to ${round}`}
      onClick={onBack}
      className="-ml-2 min-w-0 shrink"
    >
      <ChevronLeft aria-hidden />
      <span className="truncate">
        <span className="font-semibold">{round}</span> · {heading}
      </span>
    </Button>
  );
}

/**
 * The versions of the design on the phone, the original first, while its round is selected: a version's round shows
 * them too. `null` when it has none to show.
 */
function shownVersions(data: TreeData, view: OutlineView) {
  const { versions, phoneRound } = data;
  if (versions === null || view.selected !== phoneRound) return null;
  // Starred may show only some of them, the original too.
  const refined = versions.refined.filter(view.showsCard);
  if (refined.length === 0) return null;
  const cards = view.showsCard(versions.original) ? [versions.original, ...refined] : refined;
  const count = refined.length;
  const numberOf = new Map(versions.refined.map((id, index) => [id, index + 1]));
  return {
    original: versions.original,
    cards,
    count: count === 1 ? "1 version" : `${count} versions`,
    heading: `Versions of ${nameOf(data, versions.original)}`,
    // Numbered in the order asked, whatever Starred shows: "Original", "v1 · Calm grid", "v2 · Bold header".
    labelOf: ({ id }: Variant) =>
      id === versions.original ? "Original" : `v${numberOf.get(id)} · ${nameOf(data, id)}`,
  };
}

const sizeOf = ({ isExpanded }: OutlineView): CardSize => (isExpanded ? "large" : "medium");

/** A round's cards. */
function RoundCards({ data, view, ask }: RoundSectionProps & { readonly ask: ShownAsk }) {
  return (
    <CardGroup
      data={data}
      label="Round variants"
      group={roundLabel(ask)}
      cards={variantsIn(data, ask.variants.filter(view.showsCard))}
      size={sizeOf(view)}
    />
  );
}

/** Gives the section the rounds' room too, or brings them back; offered once a variant has a picture. */
function ExpandButton({
  data,
  view,
  variants,
}: RoundSectionProps & { readonly variants: readonly string[] }) {
  const { isExpanded, setExpanded } = view;
  const hasPictures = variants.some((id) => hasPicture(data.details[id], data.platform));
  if (!hasPictures && !isExpanded) return null;
  const label = isExpanded ? "Show rounds" : "Expand variants";
  const Icon = isExpanded ? Minimize2 : Maximize2;
  return (
    <Tooltip content={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        aria-expanded={isExpanded}
        onClick={() => setExpanded(!isExpanded)}
        className="size-7 [&_svg]:size-3.5"
      >
        <Icon aria-hidden />
      </Button>
    </Tooltip>
  );
}
