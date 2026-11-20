import type { Platform, Variant } from "@variance/core/browser";
import { roundNumber } from "../ask-rounds.js";
import { keepReceipt } from "../ask-summary.js";
import { SelectedVariant, UsedVariant } from "../asks/selected-variant.js";
import type { Refinement } from "../keep.js";
import type { Mode, VarianceSnapshot } from "../types.js";

interface SelectedRowProps {
  readonly variant: Variant;
  readonly snapshot: VarianceSnapshot;
  readonly platform: Platform;
  readonly mode: Mode;
  readonly onUse: () => void;
  readonly onPick: () => void;
  readonly onRefine: (refinement: Refinement) => void;
}

/** The previewed variant's row in the composer, or the confirmation once it is in the code. */
export function SelectedRow({
  variant,
  snapshot,
  platform,
  mode,
  onUse,
  onPick,
  onRefine,
}: SelectedRowProps) {
  const { details, asks, used, tree } = snapshot;
  const name = details[variant.id]?.name ?? variant.id;
  if (used?.variant === variant.id) return <UsedVariant name={name} diffUrl={used.diffUrl} />;
  const index = asks.findIndex((ask) => ask.variants.includes(variant.id));
  const ask = asks[index];
  const round = roundNumber(asks, index);
  const position = ask === undefined ? 0 : ask.variants.indexOf(variant.id) + 1;
  const parentName = variant.parent === null ? "" : (details[variant.parent]?.name ?? variant.parent);
  return (
    <SelectedVariant
      variant={variant}
      details={details[variant.id]}
      platform={platform}
      mode={mode}
      number={round === null ? "Refine" : `${round}.${position}`}
      parentName={parentName}
      receipt={ask === undefined ? null : keepReceipt(ask.selection, ask.keep)}
      isCurrent={tree.current === variant.id}
      onUse={onUse}
      onPick={onPick}
      onRefine={onRefine}
    />
  );
}
