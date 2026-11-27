import type { Platform, Variant } from "@codual/variants-core/browser";
import { roundLabel } from "../ask-rounds.js";
import { fixedReceipt } from "../ask-summary.js";
import { SelectedVariant, UsedVariant } from "../asks/selected-variant.js";
import type { QuickAsk } from "../fixed.js";
import type { VariantsSnapshot } from "../types.js";

interface SelectedRowProps {
  readonly variant: Variant;
  readonly snapshot: VariantsSnapshot;
  readonly platform: Platform;
  readonly onUse: () => void;
  readonly onQuickAsk: (quickAsk: QuickAsk) => void;
}

/** The previewed variant's row in the composer, or the confirmation once it is in the code. */
export function SelectedRow({ variant, snapshot, platform, onUse, onQuickAsk }: SelectedRowProps) {
  const { details, asks, used } = snapshot;
  const name = details[variant.id]?.name ?? variant.id;
  if (used?.variant === variant.id) return <UsedVariant name={name} diffUrl={used.diffUrl} />;
  const index = asks.findIndex((ask) => ask.variants.includes(variant.id));
  // A variant from no ask (the agent made it outside one) has no round number or receipt.
  const ask = index === -1 ? undefined : asks[index];
  const number = ask === undefined ? null : roundLabel(asks, index);
  const parentName = variant.parent === null ? "" : (details[variant.parent]?.name ?? variant.parent);
  return (
    <SelectedVariant
      variant={variant}
      details={details[variant.id]}
      platform={platform}
      number={number}
      parentName={parentName}
      receipt={ask === undefined ? null : fixedReceipt(ask.selection, ask.keep)}
      onUse={onUse}
      onQuickAsk={onQuickAsk}
    />
  );
}
