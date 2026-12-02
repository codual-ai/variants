import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { roundLabel } from "../ask-rounds.js";
import { AskEndLine } from "../asks/ask-end-line.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { hasPicture } from "../variant-state.js";
import { CardGroup, type CardSize, revealPhoneCard } from "./card-group.js";
import { CurrentSection, SECTION, SECTION_LIST } from "./current-section.js";
import { RoundTitle } from "./round-title.js";
import { nameOf, type TreeData, variantsIn } from "./tree-data.js";
import type { OutlineView } from "./use-outline-view.js";

interface RoundSectionProps {
  readonly data: TreeData;
  readonly view: OutlineView;
}

/** The selected round under the list of rounds, or your current screen. Expanded, it takes the rounds' place, with larger cards. */
export function RoundSection(props: RoundSectionProps) {
  const { data, view } = props;
  const ask = data.outline.rounds.get(view.selected);
  if (ask !== undefined) return <AskedSection ask={ask} {...props} />;
  return (
    <CurrentSection
      data={data}
      size={sizeOf(view)}
      end={<ExpandButton data={data} view={view} variants={[]} />}
    />
  );
}

/**
 * A round: what was asked, how it ended, and its variants as cards, then the versions of the one on the phone. Only the
 * cards scroll.
 */
function AskedSection({ data, view, ask }: RoundSectionProps & { readonly ask: ShownAsk }) {
  const list = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the phone, the round and the layout say when, not what
  useEffect(() => {
    if (list.current !== null && !revealPhoneCard(list.current)) list.current.scrollTop = 0;
  }, [data.previewing, view.selected, view.isExpanded]);
  return (
    <section aria-label={roundLabel(ask)} className={SECTION}>
      <RoundTitle
        data={data}
        ask={ask}
        end={<ExpandButton data={data} view={view} variants={ask.variants} />}
      />
      <AskEndLine ask={ask} />
      {ask.isQueued && (
        <p className="text-variants-meta text-muted-foreground">{data.queueActions(ask).words}</p>
      )}
      <div ref={list} className={SECTION_LIST}>
        <RoundCards data={data} view={view} ask={ask} />
      </div>
    </section>
  );
}

const sizeOf = ({ isExpanded }: OutlineView): CardSize => (isExpanded ? "large" : "small");

/** A round's cards, then the versions of the variant on the phone, the original first, when it has some. */
function RoundCards({ data, view, ask }: RoundSectionProps & { readonly ask: ShownAsk }) {
  const { versions, phoneRound } = data;
  const size = sizeOf(view);
  const versionCards =
    versions === null ? [] : [versions.original, ...versions.refined].filter(view.showsCard);
  const heading = versions === null ? "" : `Versions of ${nameOf(data, versions.original)}`;
  return (
    <>
      <CardGroup
        data={data}
        label="Round variants"
        group={roundLabel(ask)}
        cards={variantsIn(data, ask.variants.filter(view.showsCard))}
        size={size}
      />
      {versions !== null && versionCards.length > 0 && view.selected === phoneRound && (
        <div className="flex flex-col gap-1.5">
          <h4 className="wrap-anywhere text-variants-meta text-muted-foreground">{heading}</h4>
          <CardGroup
            data={data}
            label={heading}
            group={heading}
            cards={variantsIn(data, versionCards)}
            original={versions.original}
            size={size}
          />
        </div>
      )}
    </>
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
