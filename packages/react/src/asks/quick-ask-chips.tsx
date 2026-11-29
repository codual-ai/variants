import { fixedLabels, QUICK_ASKS, type QuickAsk } from "../fixed.js";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";

/** What a chip does, for its tooltip. */
function chipTip(quickAsk: QuickAsk, fromName: string): string {
  const { makes, fixed } = QUICK_ASKS[quickAsk];
  return `${makes} from ${fromName}, keeping ${fixedLabels(fixed).join(", ").toLowerCase()}.`;
}

/** "Try: Design directions · More like this": each fills the box, and only sending starts it. */
export function QuickAskChips({
  quickAsks,
  fromName,
  onFill,
}: {
  readonly quickAsks: readonly QuickAsk[];
  readonly fromName: string;
  readonly onFill: (quickAsk: QuickAsk) => void;
}) {
  return (
    <fieldset className="mb-2 flex flex-wrap items-center gap-2 text-variants-meta">
      <legend className="float-left mr-1 text-muted-foreground">Try:</legend>
      {quickAsks.map((quickAsk) => (
        <Tooltip key={quickAsk} content={chipTip(quickAsk, fromName)}>
          <Button variant="outline" size="xs" className="rounded-full" onClick={() => onFill(quickAsk)}>
            {QUICK_ASKS[quickAsk].text}
          </Button>
        </Tooltip>
      ))}
    </fieldset>
  );
}
