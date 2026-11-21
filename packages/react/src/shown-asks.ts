import type { Tree } from "@variance/core/browser";
import type { Ask } from "./types.js";

/** An ask as the workspace shows it: only the variants that made it, and why the others were skipped. */
export interface ShownAsk extends Ask {
  readonly skipped: readonly string[];
}

/** Leaves out the variants the agent couldn't get working, keeping each one's reason. */
export function withoutSkipped(asks: readonly Ask[], tree: Tree): readonly ShownAsk[] {
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  return asks.map((ask) => {
    const variants: string[] = [];
    const skipped: string[] = [];
    for (const id of ask.variants) {
      const status = byId.get(id)?.status;
      if (status === undefined) continue;
      if (status.state === "failed" || status.state === "rejected") skipped.push(status.reason);
      else variants.push(id);
    }
    return { ...ask, variants, skipped };
  });
}
