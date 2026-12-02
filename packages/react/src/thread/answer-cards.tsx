import { ChevronLeft, ChevronRight } from "lucide-react";
import { roundLabel } from "../ask-rounds.js";
import { unless } from "../asks/round-actions.js";
import { stepCards } from "../tree/card-group.js";
import { nameOf, type TreeData, variantsIn } from "../tree/tree-data.js";
import { VariantCard } from "../tree/variant-card.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";
import type { Turn } from "./use-thread.js";

/** A folded card's place slides to nothing, its card as wide as ever, so its name wraps the same. */
const PLACE =
  "flex shrink-0 justify-end overflow-hidden transition-[width] duration-300 motion-reduce:transition-none";

interface AnswerCardsProps {
  readonly data: TreeData;
  readonly turn: Turn;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * An ask's variants as cards, one Tab stop, which ← → step along. A round someone went on from shows the one they
 * chose first, and folds the others away behind "2 more"; the latest shows them all.
 */
export function AnswerCards({ data, turn: { ask, wentOn }, isOpen, onOpenChange }: AnswerCardsProps) {
  const { previewing } = data;
  const cards = variantsIn(data, ask.variants);
  const others = cards.filter(({ id }) => id !== wentOn);
  const folds = others.length > 0 && others.length < cards.length;
  const inOrder = [...cards.filter(({ id }) => id === wentOn), ...others];
  const isFolded = (id: string) => folds && !isOpen && id !== wentOn;
  const shown = inOrder.filter(({ id }) => !isFolded(id));
  const tabStop = shown.some(({ id }) => id === previewing) ? previewing : shown[0]?.id;
  const group = roundLabel(ask);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <ul
        aria-label={`${group} variants`}
        onKeyDown={(event) => stepCards(event, data.onPreview)}
        className={cn("-m-1 flex min-w-0", folds ? "overflow-x-auto [scrollbar-width:thin]" : "flex-wrap")}
      >
        {inOrder.map((variant) => (
          <li
            key={variant.id}
            inert={isFolded(variant.id)}
            className={cn(PLACE, isFolded(variant.id) ? "w-0" : "w-34")}
          >
            <div className="w-34 shrink-0 p-1">
              <VariantCard
                data={data}
                variant={variant}
                label={nameOf(data, variant.id)}
                place={`${cards.indexOf(variant) + 1} of ${cards.length}`}
                group={group}
                isTabStop={tabStop === variant.id}
                size="small"
              />
            </div>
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
          onOpenChange={onOpenChange}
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

/** "2 more ›" beside a folded round, "‹ Show less" beside an open one. */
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
