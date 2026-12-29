import { LoaderCircle } from "lucide-react";
import { variantCount } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";

/** How the page stops the running ask, and whether it is stopping now. */
export interface StopControl {
  readonly onStop: () => void;
  readonly isStopping: boolean;
}

export const STOPPING = "Stopping…";

/** "Making 3 variants · 1 of 3 ready" while an ask runs. */
function RunningLine({ ask, ready }: { readonly ask: ShownAsk; readonly ready: number }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <LoaderCircle aria-hidden className="size-3.5 shrink-0 animate-spin motion-reduce:hidden" />
      <span className="truncate">{`Making ${variantCount(ask.wanted)} · ${ready} of ${ask.wanted} ready`}</span>
    </span>
  );
}

interface RunningStripProps {
  readonly ask: ShownAsk;
  /** Its round in the tree, such as "Round 6". */
  readonly round: string;
  readonly ready: number;
  /** Absent when the source can't stop an ask. */
  readonly stop: StopControl | null;
}

/** The running ask, pinned just above the ask box so its progress and Stop never scroll away. */
export function RunningStrip({ ask, round, ready, stop }: RunningStripProps) {
  return (
    <section
      aria-label="Running ask"
      data-variants-part="running"
      className="mb-2 flex h-9 items-center gap-2 rounded-lg border border-border bg-background pr-1 pl-3 text-variants-meta text-muted-foreground shadow-variants-sm"
    >
      <span className="shrink-0 font-medium text-foreground">{round}</span>
      <RunningLine ask={ask} ready={ready} />
      {stop !== null && (
        <Button
          variant="outline"
          size="xs"
          aria-disabled={stop.isStopping || undefined}
          aria-busy={stop.isStopping || undefined}
          onClick={() => !stop.isStopping && stop.onStop()}
          className="ml-auto shrink-0"
        >
          {stop.isStopping && <LoaderCircle aria-hidden className="animate-spin motion-reduce:hidden" />}
          {stop.isStopping ? STOPPING : "Stop"}
        </Button>
      )}
    </section>
  );
}
