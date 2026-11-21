import type { Platform, Variant } from "@variance/core/browser";
import { roundNumber } from "../ask-rounds.js";
import { fixedReceipt } from "../ask-summary.js";
import { SelectedVariant, UsedVariant } from "../asks/selected-variant.js";
import type { QuickAsk } from "../fixed.js";
import type { Mode, VarianceSnapshot } from "../types.js";

interface SelectedRowProps {
  readonly variant: Variant;
  readonly snapshot: VarianceSnapshot;
  readonly platform: Platform;
  readonly mode: Mode;
  readonly onUse: () => void;
  readonly onPick: () => void;
  readonly onQuickAsk: (quickAsk: QuickAsk) => void;
}

/** The previewed variant's row in the composer, or the confirmation once it is in the code. */
export function SelectedRow({
  variant,
  snapshot,
  platform,
  mode,
  onUse,
  onPick,
  onQuickAsk,
}: SelectedRowProps) {
  const { details, asks, used, tree } = snapshot;
  const name = details[variant.id]?.name ?? variant.id;
  if (used?.variant === variant.id) return <UsedVariant name={name} diffUrl={used.diffUrl} />;
  const index = asks.findIndex((ask) => ask.variants.includes(variant.id));
  // A variant from no ask (the agent made it outside one) has no round number or receipt.
  const ask = index === -1 ? undefined : asks[index];
  const number =
    ask === undefined
      ? null
      : ask.mode === "refine"
        ? "Refine"
        : `${roundNumber(asks, index)}.${ask.variants.indexOf(variant.id) + 1}`;
  const parentName = variant.parent === null ? "" : (details[variant.parent]?.name ?? variant.parent);
  return (
    <SelectedVariant
      variant={variant}
      details={details[variant.id]}
      platform={platform}
      mode={mode}
      number={number}
      parentName={parentName}
      receipt={ask === undefined ? null : fixedReceipt(ask.selection, ask.keep)}
      isCurrent={tree.current === variant.id}
      onUse={onUse}
      onPick={onPick}
      onQuickAsk={onQuickAsk}
    />
  );
}
