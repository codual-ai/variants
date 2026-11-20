import { Sparkles } from "lucide-react";
import type { Ask } from "../types.js";
import { ROOT_HEIGHT, type RoundsLayout } from "./round-layout.js";

/** How far above its row a round's label sits, clear of the line it branches on. */
const LABEL_RISE = 60;

const PILL =
  "absolute inline-flex h-[22px] items-center gap-[5px] rounded-full border border-border bg-background px-2 text-[11px] whitespace-nowrap text-muted-foreground";

interface RoundLabelProps {
  readonly ask: Ask;
  readonly label: string;
  readonly layout: RoundsLayout;
  /** The first round sits centered under the original; later rounds sit above their own row. */
  readonly isFirst: boolean;
}

/** "R2 Keep layout, new looks" on the line a round grows from; a typed ask is shown in quotes. */
export function RoundLabel({ ask, label, layout, isFirst }: RoundLabelProps) {
  const parent = layout.parents.get(ask.id);
  if (parent === undefined) return null;
  const style = isFirst
    ? { left: parent.x, top: parent.y + 7, transform: "translateX(-50%)" }
    : { left: parent.x + 8, top: (layout.cards.get(ask.variants[0] ?? "")?.y ?? parent.y) - LABEL_RISE };
  return (
    <span className={PILL} style={style}>
      <b className="font-medium text-foreground">{label}</b>
      {ask.refinement === null ? `“${ask.text}”` : ask.text}
    </span>
  );
}

/** The pill on the dashed line before the first ask. */
export function FirstAskLabel({ width }: { readonly width: number }) {
  return (
    <span className={PILL} style={{ left: width / 2 + 8, top: ROOT_HEIGHT + 20 }}>
      <Sparkles aria-hidden className="size-[11px]" />
      Your first ask
    </span>
  );
}
