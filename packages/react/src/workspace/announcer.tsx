import { useState } from "react";
import { variantCount } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantsSnapshot } from "../types.js";

interface Seen {
  readonly snapshot: VariantsSnapshot;
  readonly message: string;
}

/** What changed between two snapshots that a screen reader should hear, if anything. */
function newsOf(
  before: VariantsSnapshot,
  after: VariantsSnapshot,
  asks: readonly ShownAsk[],
): string | undefined {
  const nameOf = (id: string) => after.details[id]?.name ?? id;
  for (const ask of asks) {
    if (ask.isQueued) {
      if (before.queue.asks.some(({ id }) => id === ask.id)) continue;
      return "Added to the queue";
    }
    const was = before.asks.find((each) => each.id === ask.id);
    if (was === undefined && ask.seconds === null) return `Asking for ${variantCount(ask.wanted)}`;
    if (was?.seconds === null && ask.seconds !== null) {
      return ask.ended === "stopped"
        ? `Ask stopped. ${variantCount(ask.variants.length)} kept`
        : `${variantCount(ask.variants.length)} ready`;
    }
  }
  const { emptyAsk } = after;
  if (emptyAsk !== null && emptyAsk.ask.id !== before.emptyAsk?.ask.id) return emptyAsk.why;
  if (after.used !== null && after.used.variant !== before.used?.variant) {
    return `${nameOf(after.used.variant)} is now in your code`;
  }
  const failed = Object.keys(after.details).find(
    (id) => after.details[id]?.preview?.phase === "failed" && before.details[id]?.preview?.phase !== "failed",
  );
  return failed === undefined ? undefined : `No preview for ${nameOf(failed)}`;
}

/** A polite live region saying what just happened: an ask queued, starting, finishing or stopping, a preview failing. */
export function Announcer({
  snapshot,
  asks,
}: {
  readonly snapshot: VariantsSnapshot;
  readonly asks: readonly ShownAsk[];
}) {
  const [seen, setSeen] = useState<Seen>({ snapshot, message: "" });
  if (seen.snapshot !== snapshot) {
    setSeen({ snapshot, message: newsOf(seen.snapshot, snapshot, asks) ?? seen.message });
  }
  return (
    <p aria-live="polite" className="sr-only">
      {seen.message}
    </p>
  );
}
