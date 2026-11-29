import { Sparkles } from "lucide-react";
import type { Ask } from "../types.js";
import { Badge } from "../ui/badge.js";
import { ROOT_HEIGHT, type RoundsLayout } from "./round-layout.js";

/** How far above its row a round's label sits, clear of the line it branches on. */
const LABEL_RISE = 60;

const PILL = "max-w-full bg-background";

interface RoundLabelProps {
  readonly ask: Ask;
  readonly label: string;
  readonly layout: RoundsLayout;
  /** The first round sits centered under the original; later rounds sit above their own row. */
  readonly isFirst: boolean;
}

/**
 * "R2 Same layout, new looks" on the line a round grows from; a typed ask is shown in quotes. Long asks are cut
 * short to fit the tree, with the full text on hover.
 */
export function RoundLabel({ ask, label, layout, isFirst }: RoundLabelProps) {
  const parent = layout.parents.get(ask.id);
  if (parent === undefined) return null;
  const text = ask.quickAsk === null ? `“${ask.text}”` : ask.text;
  const pill = (
    <Badge title={`${label} ${text}`} className={PILL}>
      <span className="text-foreground">{label}</span>
      <span className="truncate">{text}</span>
    </Badge>
  );
  if (isFirst) {
    return (
      <div className="absolute inset-x-0 flex justify-center px-2" style={{ top: parent.y + 7 }}>
        {pill}
      </div>
    );
  }
  const left = parent.x + 8;
  const top = (layout.cards.get(ask.variants[0] ?? "")?.y ?? parent.y) - LABEL_RISE;
  return (
    <div className="absolute flex" style={{ left, top, maxWidth: layout.width - left }}>
      {pill}
    </div>
  );
}

/** The pill on the dashed line before the first ask, centered on it and clear of where it branches. */
export function FirstAskLabel() {
  return (
    <div className="absolute inset-x-0 flex justify-center" style={{ top: ROOT_HEIGHT + 14 }}>
      <Badge className={PILL}>
        <Sparkles aria-hidden />
        Your first ask
      </Badge>
    </div>
  );
}
