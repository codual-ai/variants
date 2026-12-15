import { ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { roundLabel } from "../ask-rounds.js";
import { unless } from "../asks/round-actions.js";
import { CARD_COLUMNS, stepCards } from "../tree/card-group.js";
import { nameOf, type TreeData, variantsIn } from "../tree/tree-data.js";
import { VariantCard } from "../tree/variant-card.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import type { Turn } from "./use-thread.js";

interface AnswerCardsProps {
  readonly data: TreeData;
  readonly turn: Turn;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

const SIZE = "medium";
/** How long a card takes to slide in or out, and how long each waits after the one before it. */
const SLIDE_MS = 260;
const STAGGER_MS = 50;

/** Whether cards may slide: not where the user asks for less motion, nor where nothing can say. */
const canSlide = () => window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches === true;

/**
 * An ask's variants as cards, as many to a row as in Variants, one Tab stop, which ← → step along. A round someone
 * went on from shows the one they chose first, and folds the others away behind "2 more" under it; the latest shows
 * them all.
 */
export function AnswerCards({ data, turn: { ask, wentOn }, isOpen, onOpenChange }: AnswerCardsProps) {
  const { previewing } = data;
  const cards = variantsIn(data, ask.variants);
  const others = cards.filter(({ id }) => id !== wentOn);
  const folds = others.length > 0 && others.length < cards.length;
  const inOrder = [...cards.filter(({ id }) => id === wentOn), ...others];
  // "Show less" closes the round at once; the others stay a moment longer, out of reach, sliding out the last first.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const changeOpen = (next: boolean) => {
    clearTimeout(leaveTimer.current);
    const slidesOut = !next && canSlide();
    setLeaving(new Set(slidesOut ? others.map(({ id }) => id) : []));
    if (slidesOut)
      leaveTimer.current = setTimeout(() => setLeaving(new Set()), SLIDE_MS + STAGGER_MS * others.length);
    onOpenChange(next);
  };
  const shown = inOrder.filter(({ id }) => !folds || isOpen || id === wentOn || leaving.has(id));
  const reachable = shown.filter(({ id }) => !leaving.has(id));
  const tabStop = reachable.some(({ id }) => id === previewing) ? previewing : reachable[0]?.id;
  const group = roundLabel(ask);
  // Unfolded, the others slide in one after another, and out the other way round.
  const slideOf = (id: string) => {
    if (leaving.has(id)) return "variants-fold";
    return folds && id !== wentOn ? "variants-unfold" : undefined;
  };
  const delayOf = (id: string, index: number) =>
    (leaving.has(id) ? shown.length - 1 - index : index) * STAGGER_MS;
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <ul
        aria-label={`${group} variants`}
        onKeyDown={(event) => stepCards(event, data.onPreview)}
        className={cn("grid w-full", CARD_COLUMNS[SIZE])}
      >
        {shown.map((variant, index) => (
          <li
            key={variant.id}
            inert={leaving.has(variant.id)}
            className={slideOf(variant.id)}
            style={{ "--variants-unfold-delay": `${delayOf(variant.id, index)}ms` } as CSSProperties}
          >
            <VariantCard
              data={data}
              variant={variant}
              label={nameOf(data, variant.id)}
              place={`${cards.indexOf(variant) + 1} of ${cards.length}`}
              group={group}
              isTabStop={tabStop === variant.id}
              size={SIZE}
            />
          </li>
        ))}
      </ul>
      {folds && (
        <FoldPill
          count={others.length}
          isOpen={isOpen}
          off={
            others.some(({ id }) => id === previewing) ? `${nameOf(data, previewing)} is on the phone.` : null
          }
          group={group}
          onOpenChange={changeOpen}
        />
      )}
    </div>
  );
}

interface FoldPillProps {
  readonly count: number;
  readonly isOpen: boolean;
  /** Why an open round can't fold: it would hide what's on the phone; `null` when it can. */
  readonly off: string | null;
  readonly group: string;
  readonly onOpenChange: (isOpen: boolean) => void;
}

/** "2 more ›" under a folded round, "‹ Show less" under an open one: the cards are to the right. */
function FoldPill({ count, isOpen, off, group, onOpenChange }: FoldPillProps) {
  const label = isOpen ? "Show less" : `Show ${count} more`;
  return (
    <Tooltip content={isOpen ? off : null}>
      <Button
        variant="outline"
        size="xs"
        aria-expanded={isOpen}
        aria-label={`${label}, ${group}`}
        {...unless(isOpen ? off : null, () => onOpenChange(!isOpen))}
        className="shrink-0 rounded-full px-2.5 font-normal"
      >
        {isOpen && <ChevronLeft aria-hidden />}
        {isOpen ? "Show less" : `${count} more`}
        {!isOpen && <ChevronRight aria-hidden />}
      </Button>
    </Tooltip>
  );
}
