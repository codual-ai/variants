import type { Variant } from "@codual/variants-core/browser";
import { ChevronLeft, Layers, Maximize2, Minimize2 } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { roundLabel } from "../ask-rounds.js";
import { AskEndLine } from "../asks/ask-end-line.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { HIDDEN_WHEN_NARROW, SHOWN_WHEN_NARROW } from "../ui/narrow.js";
import { Tooltip } from "../ui/tooltip.js";
import { hasPicture } from "../variant-state.js";
import { CardGroup, ORIGINAL } from "./card-group.js";
import { CurrentSection, SECTION, SECTION_LIST, SECTION_ROW } from "./current-section.js";
import { DesignNote } from "./design-note.js";
import { centerPhoneCard, glideToPhoneCard, revealPhoneCard } from "./phone-card.js";
import { RoundTitle, TitleRow } from "./round-title.js";
import { nameOf, type TreeData, variantsIn } from "./tree-data.js";
import type { OutlineView } from "./use-outline-view.js";
import type { CardSize } from "./variant-card.js";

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
  // Over a note the cards are one row, so the section is as tall for every round.
  const isRow = data.showsNote;
  const cardSize = isRow ? rowSizeOf(view) : sizeOf(view);
  const versions = shownVersions(data, view);
  const isOpen = versions !== null && versionsOpen?.original === versions.original;
  const shown = isOpen ? versions.cards : ask.variants.filter(view.showsCard);
  // The versions start with their own original.
  const original = isOpen ? undefined : data.originalOf(ask);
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: the phone, the round, the card's place and the layout say when, not what
  useEffect(() => {
    if (list.current === null) return;
    const reveal = isRow ? glideToPhoneCard : revealPhoneCard;
    if (reveal(list.current)) return;
    list.current.scrollTop = 0;
    list.current.scrollLeft = 0;
  }, [data.previewing, view.selected, view.isExpanded, shown.indexOf(data.previewing), isOpen]);
  // A row keeps the phone's card in the middle as the panel is resized, at once, as a glide would trail the drag.
  useEffect(() => {
    const row = list.current;
    if (!isRow || row === null) return;
    const observer = new ResizeObserver(() => centerPhoneCard(row));
    observer.observe(row);
    return () => observer.disconnect();
  }, [isRow]);
  const expand = <ExpandButton data={data} view={view} variants={isOpen ? versions.cards : ask.variants} />;
  // The versions take the room the round's cards had, so the area doesn't change size; more scroll.
  const keptHeight = isOpen && !view.isExpanded && !isRow ? versionsOpen.height : null;
  return (
    <section aria-label={roundLabel(ask)} className={cn(SECTION, isRow && view.isExpanded && "flex-1")}>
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
                <VersionsButton
                  ref={swapButton}
                  count={versions.count}
                  of={nameOf(data, versions.original)}
                  onOpen={() =>
                    swap({
                      original: versions.original,
                      height: view.isExpanded ? null : (list.current?.offsetHeight ?? null),
                    })
                  }
                />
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
      {/* Expanded, the cards are sized by the room here, and the note stays right under them. */}
      <div className={isRow && view.isExpanded ? "min-h-0 flex-1 [container-type:size]" : "contents"}>
        <div
          ref={list}
          className={isRow ? SECTION_ROW : SECTION_LIST}
          style={keptHeight === null ? undefined : { height: keptHeight }}
        >
          <CardGroup
            key={isOpen ? "versions" : "round"}
            data={data}
            label={isOpen ? versions.heading : "Round variants"}
            group={isOpen ? versions.heading : roundLabel(ask)}
            cards={variantsIn(data, shown)}
            labelOf={isOpen ? versions.labelOf : undefined}
            size={cardSize}
            original={original && { variant: original, onPreview: view.previewOriginal }}
          />
        </div>
        {data.showsNote && (
          <DesignNote data={data} cards={original === undefined ? shown : [original.id, ...shown]} />
        )}
      </div>
    </section>
  );
}

interface VersionsButtonProps {
  readonly ref: RefObject<HTMLButtonElement | null>;
  readonly count: number;
  /** The design's name. */
  readonly of: string;
  readonly onOpen: () => void;
}

/** "4 versions", which swaps the round's cards for them; in a narrow panel an icon and the number, so the title fits. */
function VersionsButton({ ref, count, of, onOpen }: VersionsButtonProps) {
  const word = count === 1 ? "version" : "versions";
  const label = `${count} ${word}`;
  return (
    <Tooltip content={`${label} of ${of}`}>
      <Button ref={ref} variant="outline" size="xs" aria-label={label} onClick={onOpen}>
        <Layers aria-hidden className={SHOWN_WHEN_NARROW} />
        <span>
          {count}
          <span className={HIDDEN_WHEN_NARROW}> {word}</span>
        </span>
      </Button>
    </Tooltip>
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
  const numberOf = new Map(versions.refined.map((id, index) => [id, index + 1]));
  return {
    original: versions.original,
    cards,
    count: refined.length,
    heading: `Versions of ${nameOf(data, versions.original)}`,
    // Numbered in the order asked, whatever Starred shows: "Original", "v1 · Calm grid", "v2 · Bold header".
    labelOf: ({ id }: Variant) =>
      id === versions.original ? ORIGINAL : `v${numberOf.get(id)} · ${nameOf(data, id)}`,
  };
}

const sizeOf = ({ isExpanded }: OutlineView): CardSize => (isExpanded ? "large" : "medium");
const rowSizeOf = ({ isExpanded }: OutlineView): CardSize => (isExpanded ? "tallRow" : "row");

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
